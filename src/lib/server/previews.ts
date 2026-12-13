import "server-only";

import type { VideoPreviews } from "@/lib/api-types";

import { PLAYBACK_URL_TTL_SEC, PREVIEW_URL_TTL_SEC, PREVIEWS, S3_PREFIXES } from "./config";
import { listKeys, presignGet } from "./s3";
import type { VideoRow } from "./videos";

export function previewPrefix(videoId: string): string {
  return `${S3_PREFIXES.media}${videoId}/`;
}

/**
 * The job's outputs, found by listing rather than by predicting MediaConvert's file names.
 * Undefined when one is missing.
 */
export async function findPreviews(
  videoId: string,
): Promise<{ playbackKey: string; audioKey: string; frameKeys: string[] } | undefined> {
  const keys = await listKeys(previewPrefix(videoId));
  const playbackKey = keys.find((key) => key.endsWith(".mp4"));
  const audioKey = keys.find((key) => key.endsWith(".mp3"));
  // Zero-padded sequence numbers (frame.0000000.jpg), so name order is capture order.
  const frameKeys = keys.filter((key) => key.endsWith(".jpg")).sort();
  if (!playbackKey || !audioKey || frameKeys.length === 0) return undefined;
  return { playbackKey, audioKey, frameKeys };
}

/** Nothing until the video is ready; then the H.264 copy, or the original for videos from before copies. */
export async function presignPlayback(row: VideoRow): Promise<string | null> {
  if (row.status !== "ready") return null;
  return row.playback_key
    ? presignGet(row.playback_key, PLAYBACK_URL_TTL_SEC, "video/mp4")
    : presignGet(row.s3_key, PLAYBACK_URL_TTL_SEC, row.content_type);
}

export async function presignPreviews(row: VideoRow): Promise<VideoPreviews | null> {
  const frameKeys = row.frame_keys ?? [];
  if (!row.previews_at || !row.audio_key || !row.frame_interval_sec || frameKeys.length === 0) return null;
  const [audioUrl, ...frameUrls] = await Promise.all(
    [row.audio_key, ...frameKeys].map((key) => presignGet(key, PREVIEW_URL_TTL_SEC)),
  );
  return { audioUrl, frameIntervalSec: row.frame_interval_sec, frameUrls };
}

export async function presignPoster(row: VideoRow): Promise<string | undefined> {
  const frameKeys = row.frame_keys ?? [];
  if (row.status !== "ready" || frameKeys.length === 0) return undefined;
  const index = Math.min(frameKeys.length - 1, Math.floor(frameKeys.length * PREVIEWS.posterAt));
  return presignGet(frameKeys[index], PREVIEW_URL_TTL_SEC);
}
