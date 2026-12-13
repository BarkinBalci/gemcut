import "server-only";

import { getEmbeddingJob, invocationJobId } from "./bedrock";
import { EMBEDDING, PROCESSING, STALE_UPLOAD_AFTER_SEC } from "./config";
import { query, toVectorLiteral, transaction } from "./db";
import { getPreviewJob } from "./mediaconvert";
import { findPreviews } from "./previews";
import { bucketName, listKeys, parseS3Uri, readText } from "./s3";
import { markFailed, recordPreviews } from "./videos";

// Nothing runs on a schedule on Amplify Hosting, so the video routes call this to move videos forward.
// A video has two jobs, Nova's embeddings and MediaConvert's previews, and becomes ready once both
// are collected. Videos from before previews have only the first.

const RESULT_FILE = "segmented-embedding-result.json";

/** Retrying won't fix it, so the video is marked failed. */
class CollectFailure extends Error {
  readonly name = "CollectFailure";
}

interface ClaimedVideo {
  id: string;
  nova_invocation_arn: string;
  nova_output_prefix: string | null;
  embedded_at: Date | null;
  mediaconvert_job_id: string | null;
  previews_at: Date | null;
}

export async function advanceProcessing(options: { videoId?: string } = {}): Promise<void> {
  const started = Date.now();
  const videoId = options.videoId ?? null;

  if (!videoId) {
    // Presigned part URLs are long expired by now: the upload is never coming.
    await query(
      `update public.videos
          set status = 'failed', error = 'The upload didn''t finish.'
        where status = 'uploading' and created_at < now() - make_interval(secs => $1)`,
      [STALE_UPLOAD_AFTER_SEC],
    );
  }

  const { rows: claimed } = await query<ClaimedVideo>(
    `update public.videos v
        set checked_at = now()
      where v.id in (
        select id from public.videos
         where status = 'processing'
           and nova_invocation_arn is not null
           and (checked_at is null or checked_at < now() - make_interval(secs => $1))
           and ($3::uuid is null or id = $3::uuid)
         order by checked_at nulls first
         limit $2
         for update skip locked)
      returning v.id, v.nova_invocation_arn, v.nova_output_prefix,
                v.embedded_at, v.mediaconvert_job_id, v.previews_at`,
    [PROCESSING.checkIntervalSec, PROCESSING.maxChecksPerRequest, videoId],
  );
  if (claimed.length === 0) return;

  const checks = await Promise.all(
    claimed.map(async (video) => {
      const [nova, previews] = await Promise.allSettled([
        video.embedded_at ? undefined : getEmbeddingJob(video.nova_invocation_arn),
        video.mediaconvert_job_id && !video.previews_at ? getPreviewJob(video.mediaconvert_job_id) : undefined,
      ]);
      return { video, nova, previews };
    }),
  );

  let collects = 0;
  for (const { video, nova, previews } of checks) {
    try {
      if (previews.status === "rejected") {
        console.error("GetJob failed", previews.reason);
      } else if (previews.value?.status === "Failed") {
        console.error(`Preview job for ${video.id} failed`, previews.value.detail);
        await markFailed(video.id, `Processing failed: ${previews.value.reason}.`);
        continue;
      } else if (previews.value?.status === "Complete") {
        await collectPreviews(video.id);
      }

      if (nova.status === "rejected") {
        console.error("GetAsyncInvoke failed", nova.reason);
      } else if (nova.value?.status === "Failed") {
        await markFailed(video.id, `Processing failed: ${withoutArns(nova.value.message)}`);
      } else if (nova.value?.status === "Completed") {
        if (collects >= PROCESSING.maxCollectsPerRequest) continue;
        if (Date.now() - started > PROCESSING.budgetMs) continue;
        collects += 1;
        await collect(video, nova.value.outputS3Uri);
      }
    } catch (error) {
      console.error(`Advancing video ${video.id} failed`, error);
    }
  }
}

/** One listing and one update, the same whichever request does it, so it needs no claim. */
async function collectPreviews(videoId: string): Promise<void> {
  const found = await findPreviews(videoId);
  if (!found) {
    await markFailed(videoId, "Processing finished, but its previews were not found.");
    return;
  }
  await recordPreviews(videoId, found);
}

async function collect(video: ClaimedVideo, reportedOutputUri: string | undefined): Promise<void> {
  const { rowCount } = await query(
    `update public.videos
        set collecting_at = now()
      where id = $1 and status = 'processing'
        and (collecting_at is null or collecting_at < now() - make_interval(secs => $2))`,
    [video.id, PROCESSING.collectClaimTimeoutSec],
  );
  if (!rowCount) return; // another request is collecting it, or it is no longer processing

  const releaseClaim = () =>
    query(`update public.videos set collecting_at = null where id = $1`, [video.id]).catch(() => {});

  let segments: Segment[];
  try {
    segments = await readSegments(video, reportedOutputUri);
  } catch (error) {
    if (error instanceof CollectFailure) {
      await markFailed(video.id, error.message);
      return;
    }
    // Probably transient (S3 throttling, a network error): let the next check try again.
    await releaseClaim();
    throw error;
  }

  try {
    await storeSegments(video.id, segments);
  } catch (error) {
    await releaseClaim();
    throw error;
  }
}

async function storeSegments(videoId: string, segments: Segment[]): Promise<void> {
  await transaction(async (client) => {
    await client.query(`delete from public.video_segments where video_id = $1`, [videoId]);
    for (let start = 0; start < segments.length; start += PROCESSING.insertBatchSize) {
      const batch = segments.slice(start, start + PROCESSING.insertBatchSize);
      const values: unknown[] = [];
      const tuples = batch.map((segment, i) => {
        const p = i * 5;
        values.push(videoId, segment.index, segment.startSec, segment.endSec, toVectorLiteral(segment.embedding));
        return `($${p + 1}, $${p + 2}, $${p + 3}, $${p + 4}, $${p + 5}::extensions.vector)`;
      });
      await client.query(
        `insert into public.video_segments (video_id, segment_index, start_sec, end_sec, embedding)
         values ${tuples.join(", ")}`,
        values,
      );
    }
    await client.query(
      `update public.videos
          set embedded_at = now(),
              collecting_at = null,
              error = null,
              status = case when mediaconvert_job_id is null or previews_at is not null then 'ready' else status end
        where id = $1 and status = 'processing'`,
      [videoId],
    );
  });
}

interface Segment {
  index: number;
  startSec: number;
  endSec: number;
  embedding: number[];
}

interface SegmentedEmbeddingResult {
  embeddingResults?: {
    embeddingType?: string;
    status?: string;
    failureReason?: string;
    message?: string;
    outputFileUri?: string;
  }[];
}

interface SegmentLine {
  embedding?: unknown;
  segmentMetadata?: {
    segmentIndex?: unknown;
    segmentStartSeconds?: unknown;
    segmentEndSeconds?: unknown;
  };
  status?: string;
  failureReason?: string;
  message?: string;
}

async function readSegments(video: ClaimedVideo, reportedOutputUri: string | undefined): Promise<Segment[]> {
  const bucket = bucketName();
  const prefix = video.nova_output_prefix ?? `nova/${video.id}/`;

  // Bedrock writes to <output uri>/<job id>/; the reported URI, then a listing, cover other layouts.
  const candidates = new Set<string>([`${prefix}${invocationJobId(video.nova_invocation_arn)}/${RESULT_FILE}`]);
  const reported = reportedOutputUri ? parseS3Uri(reportedOutputUri) : undefined;
  if (reported && reported.bucket === bucket) {
    const folder = reported.key.endsWith("/") ? reported.key : `${reported.key}/`;
    candidates.add(`${folder}${RESULT_FILE}`);
  }

  let resultKey: string | undefined;
  let resultText: string | undefined;
  for (const key of candidates) {
    resultText = await readText(key);
    if (resultText !== undefined) {
      resultKey = key;
      break;
    }
  }
  if (resultText === undefined) {
    resultKey = (await listKeys(prefix)).find((key) => key.endsWith(`/${RESULT_FILE}`) || key === RESULT_FILE);
    if (resultKey) resultText = await readText(resultKey);
  }
  if (resultKey === undefined || resultText === undefined) {
    throw new CollectFailure("Processing finished, but its results were not found.");
  }

  let result: SegmentedEmbeddingResult;
  try {
    result = JSON.parse(resultText) as SegmentedEmbeddingResult;
  } catch {
    throw new CollectFailure("Processing finished, but its results could not be read.");
  }
  const entries = result.embeddingResults ?? [];
  const entry = entries.find((e) => e.embeddingType === "AUDIO_VIDEO_COMBINED") ?? entries.find((e) => e.outputFileUri);
  if (!entry) throw new CollectFailure("Processing finished without any embeddings.");
  if (entry.status === "FAILURE") {
    throw new CollectFailure(
      `Processing failed: ${withoutArns(entry.message || entry.failureReason || "no reason given")}`,
    );
  }

  let embeddingsKey: string | undefined;
  if (entry.outputFileUri) {
    const location = parseS3Uri(entry.outputFileUri);
    if (!location || location.bucket !== bucket) {
      throw new CollectFailure("Processing wrote its embeddings somewhere this app can't read.");
    }
    embeddingsKey = location.key;
  } else {
    const folder = resultKey.slice(0, resultKey.lastIndexOf("/") + 1);
    embeddingsKey = (await listKeys(folder)).find((key) => key.endsWith(".jsonl"));
  }
  const jsonl = embeddingsKey ? await readText(embeddingsKey) : undefined;
  if (jsonl === undefined) throw new CollectFailure("Processing finished, but its embeddings were not found.");

  const segments = new Map<number, Segment>();
  let firstFailure: string | undefined;
  jsonl.split("\n").forEach((raw, lineIndex) => {
    const text = raw.trim();
    if (!text) return;
    let line: SegmentLine;
    try {
      line = JSON.parse(text) as SegmentLine;
    } catch {
      return;
    }
    if (line.status && line.status !== "SUCCESS") {
      firstFailure ??= line.message || line.failureReason;
      return;
    }
    const meta = line.segmentMetadata ?? {};
    const index = typeof meta.segmentIndex === "number" ? meta.segmentIndex : lineIndex;
    const startSec = meta.segmentStartSeconds;
    const endSec = meta.segmentEndSeconds;
    const embedding = line.embedding;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      typeof startSec !== "number" ||
      typeof endSec !== "number" ||
      !Number.isFinite(startSec) ||
      !Number.isFinite(endSec) ||
      !isEmbedding(embedding)
    ) {
      return;
    }
    const start = Math.max(0, startSec);
    segments.set(index, { index, startSec: start, endSec: Math.max(start, endSec), embedding });
  });

  if (segments.size === 0) {
    throw new CollectFailure(
      `Processing found nothing to index${firstFailure ? `: ${withoutArns(firstFailure)}` : "."}`,
    );
  }
  return [...segments.values()].sort((a, b) => a.index - b.index);
}

/** ARNs name the account and role, so they stay out of messages users see. */
function withoutArns(message: string): string {
  return message.replace(/arn:aws[a-z-]*:[^\s"',)]+/gi, "[ARN]");
}

function isEmbedding(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === EMBEDDING.dimension &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}
