export type VideoStatus = "uploading" | "processing" | "ready" | "failed";

export interface Video {
  id: string;
  name: string;
  durationSec: number;
  sizeBytes: number;
  status: VideoStatus;
  /** ISO 8601. */
  createdAt: string;
  /** Set when status is "failed". */
  error?: string;
  /** In the list only: a short-lived URL of one frame, for ready videos that have previews. */
  posterUrl?: string;
}

export interface CreateUploadRequest {
  fileName: string;
  sizeBytes: number;
  contentType: string;
  /** Read in the browser from the file's metadata before uploading. */
  durationSec: number;
}

export interface CreateUploadResponse {
  videoId: string;
  uploadId: string;
  /** Bytes per part; every part but the last is exactly this size. */
  partSize: number;
  /** Presigned PUT URLs, in part order. */
  parts: { partNumber: number; url: string }[];
}

export interface CompleteUploadRequest {
  uploadId: string;
  /** The ETag response header of each part's PUT. */
  parts: { partNumber: number; etag: string }[];
}

export interface CompleteUploadResponse {
  video: Video;
}

export interface ListVideosResponse {
  /** Newest first. */
  videos: Video[];
}

export interface GetVideoResponse {
  video: Video;
  /** A short-lived URL for the <video> element: the H.264 playback copy once it exists, else the original. */
  playbackUrl: string;
  /** Null until the preview job's outputs exist, and for videos uploaded before there were previews. */
  previews: VideoPreviews | null;
}

/** Short-lived URLs of what the timeline draws. */
export interface VideoPreviews {
  /** A small mono MP3 of the soundtrack, decoded in the browser to draw the waveform. */
  audioUrl: string;
  /** Frame i (JPEG) shows the video at i × frameIntervalSec seconds. */
  frameIntervalSec: number;
  frameUrls: string[];
}

export interface SearchRequest {
  query: string;
}

export interface SearchHit {
  startSec: number;
  endSec: number;
  /** Higher is a closer match, 0 to 1. */
  score: number;
}

export interface SearchResponse {
  /** In order of start time. */
  hits: SearchHit[];
}

export interface ClaimGuestVideosResponse {
  /** How many of this browser's signed-out videos moved to the account. */
  claimed: number;
}

/** Every error response: a non-2xx status with this body. */
export interface ApiError {
  error: string;
}

/** Checked in the browser and on the server. */
export const UPLOAD_LIMITS = {
  maxDurationSec: 10 * 60,
  maxSizeBytes: 2 * 1024 * 1024 * 1024,
  contentTypes: ["video/mp4", "video/quicktime", "video/webm"],
} as const;
