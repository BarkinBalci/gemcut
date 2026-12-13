import "server-only";

import { randomUUID } from "node:crypto";

import type {
  CompleteUploadRequest,
  CompleteUploadResponse,
  CreateUploadRequest,
  CreateUploadResponse,
} from "@/lib/api-types";

import { startVideoEmbeddingJob } from "./bedrock";
import { mediaConvertConfig, S3_PREFIXES, UPLOAD_LIMITS, UPLOAD_PART_SIZE, VIDEO_EXTENSIONS } from "./config";
import { HttpError } from "./http";
import { frameIntervalSec, startPreviewJob } from "./mediaconvert";
import { previewPrefix } from "./previews";
import {
  completeMultipartUpload,
  createMultipartUpload,
  deleteObject,
  isS3Error,
  objectSize,
  partCount,
  presignUploadParts,
  s3Uri,
} from "./s3";
import type { Owner } from "./identity";
import { getOwnedVideoRow, insertVideo, markFailed, markProcessing, toVideo } from "./videos";

const MAX_NAME_CHARS = 255;

export function parseCreateUpload(body: Record<string, unknown>): CreateUploadRequest {
  const { fileName, sizeBytes, contentType, durationSec } = body;

  if (typeof fileName !== "string") throw new HttpError(400, "fileName must be a string.");
  const name = Array.from(fileName.split(/[\\/]/).pop() ?? "")
    .filter((ch) => ch >= " " && ch !== "\u007f")
    .join("")
    .trim();
  if (!name) throw new HttpError(400, "fileName must not be empty.");
  if (name.length > MAX_NAME_CHARS) {
    throw new HttpError(400, `fileName must be at most ${MAX_NAME_CHARS} characters.`);
  }

  if (typeof sizeBytes !== "number" || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new HttpError(400, "sizeBytes must be a positive whole number.");
  }
  if (sizeBytes > UPLOAD_LIMITS.maxSizeBytes) {
    throw new HttpError(413, "The video is larger than 2 GB.");
  }

  const type = typeof contentType === "string" ? contentType.trim().toLowerCase() : "";
  if (!(UPLOAD_LIMITS.contentTypes as readonly string[]).includes(type)) {
    throw new HttpError(415, "The video must be an MP4, MOV or WebM file.");
  }

  if (typeof durationSec !== "number" || !Number.isFinite(durationSec) || durationSec <= 0) {
    throw new HttpError(400, "durationSec must be a positive number.");
  }
  if (durationSec > UPLOAD_LIMITS.maxDurationSec) {
    throw new HttpError(400, "The video is longer than 10 minutes.");
  }

  return { fileName: name, sizeBytes, contentType: type, durationSec };
}

export async function createUpload(request: CreateUploadRequest, owner: Owner): Promise<CreateUploadResponse> {
  const videoId = randomUUID();
  const extension = VIDEO_EXTENSIONS[request.contentType as keyof typeof VIDEO_EXTENSIONS];
  const key = `${S3_PREFIXES.uploads}${videoId}/original.${extension}`;

  const uploadId = await createMultipartUpload(key, request.contentType);
  const parts = await presignUploadParts(key, uploadId, partCount(request.sizeBytes));
  await insertVideo({
    id: videoId,
    name: request.fileName,
    s3Key: key,
    contentType: request.contentType,
    sizeBytes: request.sizeBytes,
    durationSec: request.durationSec,
    uploadId,
    owner,
  });

  return { videoId, uploadId, partSize: UPLOAD_PART_SIZE, parts };
}

export function parseCompleteUpload(body: Record<string, unknown>): CompleteUploadRequest {
  const { uploadId, parts } = body;
  if (typeof uploadId !== "string" || !uploadId) throw new HttpError(400, "uploadId must be a string.");
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new HttpError(400, "parts must be a non-empty array.");
  }
  const parsed = parts.map((part: unknown) => {
    const { partNumber, etag } = (typeof part === "object" && part !== null ? part : {}) as Record<
      string,
      unknown
    >;
    if (typeof partNumber !== "number" || !Number.isInteger(partNumber) || partNumber < 1) {
      throw new HttpError(400, "Each part needs a partNumber of 1 or more.");
    }
    if (typeof etag !== "string" || !etag.trim()) {
      throw new HttpError(400, "Each part needs the etag its upload returned.");
    }
    return { partNumber, etag: etag.trim() };
  });
  parsed.sort((a, b) => a.partNumber - b.partNumber);
  return { uploadId, parts: parsed };
}

export async function completeUpload(
  videoId: string,
  request: CompleteUploadRequest,
  owner: Owner,
): Promise<CompleteUploadResponse> {
  const row = await getOwnedVideoRow(videoId, owner);
  if (!row) throw new HttpError(404, "No such video.");
  if (row.status === "processing" || row.status === "ready") return { video: toVideo(row) };
  if (row.status === "failed") throw new HttpError(409, row.error ?? "This upload has failed.");
  if (request.uploadId !== row.upload_id) throw new HttpError(409, "uploadId doesn't match this video's upload.");

  const expectedParts = partCount(Number(row.size_bytes));
  const numbers = request.parts.map((part) => part.partNumber);
  if (numbers.length !== expectedParts || numbers.some((n, i) => n !== i + 1)) {
    throw new HttpError(400, `Expected parts 1 to ${expectedParts}, once each.`);
  }

  try {
    await completeMultipartUpload(row.s3_key, request.uploadId, request.parts);
  } catch (error) {
    // NoSuchUpload: an earlier call already completed it (its object exists) or it was aborted.
    if (!isS3Error(error, "NoSuchUpload")) {
      if (isS3Error(error, "InvalidPart", "InvalidPartOrder", "EntityTooSmall")) {
        throw new HttpError(400, "S3 rejected the uploaded parts. Upload the video again.");
      }
      throw error;
    }
  }

  const size = await objectSize(row.s3_key);
  if (size === undefined) {
    const failed = await markFailed(videoId, "The upload didn't finish.");
    throw new HttpError(409, failed?.error ?? "The upload didn't finish.");
  }
  if (size > UPLOAD_LIMITS.maxSizeBytes) {
    await deleteObject(row.s3_key).catch((error) => console.error("Deleting an oversized upload failed", error));
    await markFailed(videoId, "The video is larger than 2 GB.");
    throw new HttpError(413, "The video is larger than 2 GB.");
  }

  // A missing setting answers 503 here, before either job starts, and the upload can be completed again.
  mediaConvertConfig();

  const outputPrefix = `${S3_PREFIXES.nova}${videoId}/`;
  const interval = frameIntervalSec(Number(row.duration_sec));
  const [embedding, previews] = await Promise.allSettled([
    startVideoEmbeddingJob({
      videoId,
      videoS3Uri: s3Uri(row.s3_key),
      contentType: row.content_type,
      outputS3Uri: s3Uri(outputPrefix),
    }),
    startPreviewJob({
      videoId,
      videoS3Uri: s3Uri(row.s3_key),
      outputS3Prefix: s3Uri(previewPrefix(videoId)),
      frameIntervalSec: interval,
    }),
  ]);
  if (embedding.status === "rejected" || previews.status === "rejected") {
    // A job that did start runs to its end unused: the app cancels no jobs.
    const errors = [embedding, previews].flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
    for (const error of errors) console.error(`Starting processing for ${videoId} failed`, error);
    // AWS messages can name the account and role, so the video keeps only the error's name.
    const reason = errors[0] instanceof Error && errors[0].name ? ` (${errors[0].name})` : "";
    await markFailed(videoId, `Processing couldn't start${reason}.`);
    throw new HttpError(502, "Processing couldn't start. Try uploading the video again.");
  }

  const updated = await markProcessing(videoId, {
    sizeBytes: size,
    invocationArn: embedding.value,
    outputPrefix,
    mediaConvertJobId: previews.value,
    frameIntervalSec: interval,
  });
  if (!updated) throw new HttpError(404, "No such video.");
  return { video: toVideo(updated) };
}
