import "server-only";

import { UPLOAD_LIMITS } from "@/lib/api-types";

export { UPLOAD_LIMITS };

export class ConfigError extends Error {
  readonly name = "ConfigError";
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new ConfigError(`The server isn't configured: ${name} is not set.`);
  }
  return value;
}

function optional(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

const DEFAULT_EMBEDDING_MODEL_ID = "amazon.nova-2-multimodal-embeddings-v1:0";
/** Nova 2 Multimodal Embeddings is served in us-east-1 only. */
const DEFAULT_BEDROCK_REGION = "us-east-1";

/** Set by Amplify's S3 integration. Read per call: `next build` imports routes without them. */
export function storageConfig() {
  return {
    bucket: required("BUCKET_NAME"),
    region: required("BUCKET_REGION"),
  };
}

/**
 * Set by `local run` and every deployment of an app with a backend. Without them nobody can be
 * signed in, so callers fall back to guests.
 */
export function backendConfig(): { url: string; publishableKey: string } | undefined {
  const url = optional("AMPLIFY_BACKEND_URL");
  const publishableKey = optional("AMPLIFY_BACKEND_PUBLISHABLE_KEY");
  return url && publishableKey ? { url: url.replace(/\/+$/, ""), publishableKey } : undefined;
}

/** The Bedrock integration sets BEDROCK_MODEL_ID only when it pins a model (--arn); AI_MODEL_ID is set by hand. */
export function bedrockConfig() {
  return {
    region: optional("BEDROCK_REGION") ?? DEFAULT_BEDROCK_REGION,
    modelId: optional("BEDROCK_MODEL_ID", "AI_MODEL_ID") ?? DEFAULT_EMBEDDING_MODEL_ID,
  };
}

/** Set by the environment's custom MediaConvert integration, or .env.local when run locally. */
export function mediaConvertConfig() {
  const queueArn = required("MEDIACONVERT_QUEUE_ARN");
  return {
    queueArn,
    roleArn: required("MEDIACONVERT_ROLE_ARN"),
    // arn:aws:mediaconvert:<region>:<account>:queues/<name>: jobs run in the queue's Region.
    region: queueArn.split(":")[3] || storageConfig().region,
    // Unset when run locally: the developer's own credentials read jobs without the tag.
    environment: optional("AMPLIFY_ENVIRONMENT_NAME"),
  };
}

export const VIDEO_EXTENSIONS: Record<(typeof UPLOAD_LIMITS.contentTypes)[number], string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export const S3_PREFIXES = {
  uploads: "uploads/",
  nova: "nova/",
  /** The MediaConvert role writes here and nowhere else (infra/environment.yaml). */
  media: "media/",
} as const;

/** Bytes per multipart part: 2 GiB is 128 parts, well inside S3's 10,000. */
export const UPLOAD_PART_SIZE = 16 * 1024 * 1024;
/** URLs signed with temporary credentials also stop working when those expire. */
export const UPLOAD_URL_TTL_SEC = 2 * 60 * 60;
export const STALE_UPLOAD_AFTER_SEC = 6 * 60 * 60;
export const PLAYBACK_URL_TTL_SEC = 4 * 60 * 60;
/** Frames, posters and the waveform's audio are fetched as soon as a page shows them. */
export const PREVIEW_URL_TTL_SEC = 60 * 60;

export const PREVIEWS = {
  /** The tag the environment role needs on a job to read it (infra/environment.yaml). */
  jobTag: "gemcut-env",
  /**
   * At most this many frames per video. A 2560px-wide desktop timeline has about 33 cells, so each
   * cell still gets its own frame; a phone's 6 cells load 6 of them.
   */
  maxFrames: 40,
  /** The card's poster: a frame this far in, past fade-ins and black first frames. */
  posterAt: 0.25,
} as const;

export const EMBEDDING = {
  dimension: 1024,
  segmentSeconds: 3,
} as const;

export const PROCESSING = {
  checkIntervalSec: 15,
  /** A collect claim older than this is taken to have died with its request. */
  collectClaimTimeoutSec: 120,
  maxChecksPerRequest: 5,
  maxCollectsPerRequest: 2,
  /** Stop starting new collections after this long, well inside the 60 s request limit. */
  budgetMs: 25_000,
  insertBatchSize: 50,
} as const;

export const SEARCH = {
  topK: 20,
  /** Cosine distance (1 - similarity). Loose: text-to-video similarities run low; tune on real videos. */
  maxDistance: 0.8,
  mergeGapSec: 1,
  /** Nova accepts up to 8,192. */
  maxQueryChars: 1000,
} as const;

export const LIST_LIMIT = 200;

export const GUEST_COOKIE = {
  name: "gemcut_guest",
  keyBytes: 32,
  /** Browsers cap a cookie's lifetime at 400 days. */
  maxAgeSec: 400 * 24 * 60 * 60,
} as const;
