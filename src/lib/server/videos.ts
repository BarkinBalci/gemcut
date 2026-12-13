import "server-only";

import type { Video, VideoStatus } from "@/lib/api-types";

import { LIST_LIMIT } from "./config";
import { query } from "./db";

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
  created_at: Date;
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

export async function insertVideo(video: {
  id: string;
  name: string;
  s3Key: string;
  contentType: string;
  sizeBytes: number;
  durationSec: number;
  uploadId: string;
}): Promise<VideoRow> {
  const { rows } = await query<VideoRow>(
    `insert into public.videos (id, name, s3_key, content_type, size_bytes, duration_sec, status, upload_id)
     values ($1, $2, $3, $4, $5, $6, 'uploading', $7)
     returning *`,
    [
      video.id,
      video.name,
      video.s3Key,
      video.contentType,
      video.sizeBytes,
      video.durationSec,
      video.uploadId,
    ],
  );
  return rows[0];
}

export async function getVideoRow(id: string): Promise<VideoRow | undefined> {
  if (!isUuid(id)) return undefined;
  const { rows } = await query<VideoRow>(`select * from public.videos where id = $1`, [id]);
  return rows[0];
}

export async function listVideoRows(): Promise<VideoRow[]> {
  const { rows } = await query<VideoRow>(
    `select * from public.videos order by created_at desc, id desc limit $1`,
    [LIST_LIMIT],
  );
  return rows;
}

export async function markProcessing(
  id: string,
  update: { sizeBytes: number; invocationArn: string; outputPrefix: string },
): Promise<VideoRow | undefined> {
  const { rows } = await query<VideoRow>(
    `update public.videos
        set status = 'processing',
            size_bytes = $2,
            upload_id = null,
            nova_invocation_arn = $3,
            nova_output_prefix = $4,
            checked_at = now(),
            error = null
      where id = $1 and status = 'uploading'
      returning *`,
    [id, update.sizeBytes, update.invocationArn, update.outputPrefix],
  );
  return rows[0] ?? (await getVideoRow(id));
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
