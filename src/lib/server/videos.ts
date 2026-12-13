import "server-only";

import type { Video, VideoStatus } from "@/lib/api-types";

import { LIST_LIMIT } from "./config";
import { query } from "./db";
import type { Owner } from "./identity";

/** node-postgres returns bigint and numeric columns as strings. */
export interface VideoRow {
  id: string;
  name: string;
  s3_key: string;
  content_type: string;
  size_bytes: string;
  duration_sec: string;
  status: VideoStatus;
  upload_id: string | null;
  nova_invocation_arn: string | null;
  nova_output_prefix: string | null;
  checked_at: Date | null;
  collecting_at: Date | null;
  error: string | null;
  owner_id: string | null;
  guest_key_hash: Buffer | null;
  created_at: Date;
  embedded_at: Date | null;
  mediaconvert_job_id: string | null;
  frame_interval_sec: number | null;
  previews_at: Date | null;
  playback_key: string | null;
  audio_key: string | null;
  frame_keys: string[] | null;
}

export function toVideo(row: VideoRow): Video {
  const video: Video = {
    id: row.id,
    name: row.name,
    durationSec: Number(row.duration_sec),
    sizeBytes: Number(row.size_bytes),
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
  if (row.status === "failed") video.error = row.error ?? "Processing failed.";
  return video;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

function ownedBy(owner: Owner, param: number): { sql: string; value: string | Buffer } {
  return owner.kind === "user"
    ? { sql: `owner_id = $${param}`, value: owner.userId }
    : { sql: `guest_key_hash = $${param}`, value: owner.keyHash };
}

export async function insertVideo(video: {
  id: string;
  name: string;
  s3Key: string;
  contentType: string;
  sizeBytes: number;
  durationSec: number;
  uploadId: string;
  owner: Owner;
}): Promise<VideoRow> {
  const { rows } = await query<VideoRow>(
    `insert into public.videos
       (id, name, s3_key, content_type, size_bytes, duration_sec, status, upload_id, owner_id, guest_key_hash)
     values ($1, $2, $3, $4, $5, $6, 'uploading', $7, $8, $9)
     returning *`,
    [
      video.id,
      video.name,
      video.s3Key,
      video.contentType,
      video.sizeBytes,
      video.durationSec,
      video.uploadId,
      video.owner.kind === "user" ? video.owner.userId : null,
      video.owner.kind === "guest" ? video.owner.keyHash : null,
    ],
  );
  return rows[0];
}

/** Any owner's video: for server work, never to answer a caller. */
export async function getVideoRow(id: string): Promise<VideoRow | undefined> {
  if (!isUuid(id)) return undefined;
  const { rows } = await query<VideoRow>(`select * from public.videos where id = $1`, [id]);
  return rows[0];
}

/** Undefined for another owner's video as for a missing one, so callers answer 404 to both. */
export async function getOwnedVideoRow(id: string, owner: Owner): Promise<VideoRow | undefined> {
  if (!isUuid(id)) return undefined;
  const by = ownedBy(owner, 2);
  const { rows } = await query<VideoRow>(`select * from public.videos where id = $1 and ${by.sql}`, [
    id,
    by.value,
  ]);
  return rows[0];
}

export async function listVideoRows(owner: Owner): Promise<VideoRow[]> {
  const by = ownedBy(owner, 1);
  const { rows } = await query<VideoRow>(
    `select * from public.videos where ${by.sql} order by created_at desc, id desc limit $2`,
    [by.value, LIST_LIMIT],
  );
  return rows;
}

/** Moves a browser's guest videos to the user; running it again moves nothing. */
export async function claimGuestVideos(userId: string, keyHash: Buffer): Promise<number> {
  const { rowCount } = await query(
    `update public.videos set owner_id = $1, guest_key_hash = null where guest_key_hash = $2`,
    [userId, keyHash],
  );
  return rowCount ?? 0;
}

export async function markProcessing(
  id: string,
  update: {
    sizeBytes: number;
    invocationArn: string;
    outputPrefix: string;
    mediaConvertJobId: string;
    frameIntervalSec: number;
  },
): Promise<VideoRow | undefined> {
  const { rows } = await query<VideoRow>(
    `update public.videos
        set status = 'processing',
            size_bytes = $2,
            upload_id = null,
            nova_invocation_arn = $3,
            nova_output_prefix = $4,
            mediaconvert_job_id = $5,
            frame_interval_sec = $6,
            checked_at = now(),
            error = null
      where id = $1 and status = 'uploading'
      returning *`,
    [id, update.sizeBytes, update.invocationArn, update.outputPrefix, update.mediaConvertJobId, update.frameIntervalSec],
  );
  return rows[0] ?? (await getVideoRow(id));
}

/** Ready once the segments are stored too; a request that stores them later finishes the video. */
export async function recordPreviews(
  id: string,
  previews: { playbackKey: string; audioKey: string; frameKeys: string[] },
): Promise<void> {
  await query(
    `update public.videos
        set previews_at = now(),
            playback_key = $2,
            audio_key = $3,
            frame_keys = $4,
            status = case when embedded_at is not null then 'ready' else status end
      where id = $1 and status = 'processing' and previews_at is null`,
    [id, previews.playbackKey, previews.audioKey, previews.frameKeys],
  );
}

const MAX_ERROR_CHARS = 500;

export async function markFailed(id: string, error: string): Promise<VideoRow | undefined> {
  const message = error.length > MAX_ERROR_CHARS ? `${error.slice(0, MAX_ERROR_CHARS - 1)}…` : error;
  const { rows } = await query<VideoRow>(
    `update public.videos
        set status = 'failed', error = $2, collecting_at = null
      where id = $1 and status in ('uploading', 'processing')
      returning *`,
    [id, message],
  );
  return rows[0] ?? (await getVideoRow(id));
}
