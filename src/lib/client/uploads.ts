// Module-level so uploads keep running while the person moves between pages.
import { useSyncExternalStore } from "react";
import { UPLOAD_LIMITS, type Video } from "@/lib/api-types";
import { completeUpload, createUpload } from "./api";

export type UploadPhase = "waiting" | "uploading" | "failed";

export type UploadFailure =
  | { reason: "type" }
  | { reason: "size"; sizeBytes: number }
  | { reason: "duration"; durationSec: number }
  | { reason: "unreadable" }
  | { reason: "upload" };

export interface UploadItem {
  key: string;
  name: string;
  sizeBytes: number;
  phase: UploadPhase;
  sentBytes: number;
  failure?: UploadFailure;
}

const PARALLEL_PARTS = 4;
const PART_ATTEMPTS = 3;
const PROGRESS_INTERVAL_MS = 150;

const EXTENSION_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  qt: "video/quicktime",
  webm: "video/webm",
};

export const ACCEPT = [...UPLOAD_LIMITS.contentTypes, ".mp4", ".mov", ".webm"].join(",");

interface Entry {
  item: UploadItem;
  file: File;
  contentType: string | null;
}

const EMPTY: readonly UploadItem[] = [];
let entries: Entry[] = [];
let snapshot: readonly UploadItem[] = EMPTY;
let commitTimer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let counter = 0;
const listeners = new Set<() => void>();
const completeListeners = new Set<(video: Video) => void>();

function commit() {
  if (commitTimer !== undefined) {
    clearTimeout(commitTimer);
    commitTimer = undefined;
  }
  snapshot = entries.length ? entries.map((entry) => entry.item) : EMPTY;
  guardUnload();
  listeners.forEach((listener) => listener());
}

// Progress arrives many times a second; render it a few times a second.
function commitSoon() {
  if (commitTimer === undefined) commitTimer = setTimeout(commit, PROGRESS_INTERVAL_MS);
}

function patch(key: string, change: Partial<UploadItem>, soon = false) {
  entries = entries.map((entry) =>
    entry.item.key === key ? { ...entry, item: { ...entry.item, ...change } } : entry,
  );
  if (soon) commitSoon();
  else commit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => EMPTY;

export function useUploads(): readonly UploadItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function onUploadComplete(listener: (video: Video) => void): () => void {
  completeListeners.add(listener);
  return () => {
    completeListeners.delete(listener);
  };
}

export function isActive(item: UploadItem): boolean {
  return item.phase === "waiting" || item.phase === "uploading";
}

// Type and size fail at once; the length is read when the file's turn comes.
export function enqueueUploads(files: Iterable<File>) {
  for (const file of files) {
    counter += 1;
    const contentType = contentTypeOf(file);
    const failure: UploadFailure | undefined = !contentType
      ? { reason: "type" }
      : file.size > UPLOAD_LIMITS.maxSizeBytes
        ? { reason: "size", sizeBytes: file.size }
        : undefined;
    entries = [
      ...entries,
      {
        file,
        contentType,
        item: {
          key: `u${Date.now().toString(36)}${counter}`,
          name: file.name,
          sizeBytes: file.size,
          phase: failure ? "failed" : "waiting",
          sentBytes: 0,
          failure,
        },
      },
    ];
  }
  commit();
  void pump();
}

export function retryUpload(key: string) {
  patch(key, { phase: "waiting", sentBytes: 0, failure: undefined });
  void pump();
}

export function dismissUpload(key: string) {
  entries = entries.filter((entry) => entry.item.key !== key || isActive(entry.item));
  commit();
}

let unloadGuarded = false;

function onBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  // Older browsers only show the prompt when returnValue is set.
  event.returnValue = "";
}

function guardUnload() {
  if (typeof window === "undefined") return;
  const needed = entries.some((entry) => isActive(entry.item));
  if (needed && !unloadGuarded) window.addEventListener("beforeunload", onBeforeUnload);
  if (!needed && unloadGuarded) window.removeEventListener("beforeunload", onBeforeUnload);
  unloadGuarded = needed;
}

async function pump() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = entries.find((entry) => entry.item.phase === "waiting");
      if (!next) break;
      await run(next);
    }
  } finally {
    running = false;
  }
}

async function run({ item, file, contentType }: Entry) {
  const { key } = item;
  if (!contentType) return patch(key, { phase: "failed", failure: { reason: "type" } });

  let durationSec: number;
  try {
    durationSec = await readDuration(file);
  } catch {
    return patch(key, { phase: "failed", failure: { reason: "unreadable" } });
  }
  if (durationSec > UPLOAD_LIMITS.maxDurationSec) {
    return patch(key, { phase: "failed", failure: { reason: "duration", durationSec } });
  }

  patch(key, { phase: "uploading", sentBytes: 0 });
  try {
    const upload = await createUpload({
      fileName: file.name,
      sizeBytes: file.size,
      contentType,
      durationSec,
    });
    const parts = await sendParts(file, upload.partSize, upload.parts, (sent) =>
      patch(key, { sentBytes: Math.min(sent, file.size) }, true),
    );
    patch(key, { sentBytes: file.size });
    const { video } = await completeUpload(upload.videoId, { uploadId: upload.uploadId, parts });

    entries = entries.filter((entry) => entry.item.key !== key);
    commit();
    completeListeners.forEach((listener) => listener(video));
  } catch (error) {
    console.error("Upload failed", error);
    patch(key, { phase: "failed", sentBytes: 0, failure: { reason: "upload" } });
  }
}

function contentTypeOf(file: File): string | null {
  const allowed: readonly string[] = UPLOAD_LIMITS.contentTypes;
  if (allowed.includes(file.type)) return file.type;
  // Some systems leave the type empty or vague; then the extension decides.
  const vague = !file.type || file.type === "application/octet-stream" || file.type.startsWith("video/");
  if (!vague) return null;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const byExtension = EXTENSION_TYPES[extension];
  return byExtension && allowed.includes(byExtension) ? byExtension : null;
}

function readDuration(file: File, timeoutMs = 20000): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const finish = (result: number | Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error("Timed out reading the video")), timeoutMs);

    video.preload = "metadata";
    video.muted = true;
    video.onerror = () => finish(new Error("Couldn't read the video"));
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(video.duration);
        return;
      }
      // Some WebM files don't store their length; seeking far ahead makes the browser work it out.
      video.ontimeupdate = () => {
        video.ontimeupdate = null;
        if (Number.isFinite(video.duration) && video.duration > 0) finish(video.duration);
        else finish(new Error("Couldn't read the video's length"));
      };
      video.currentTime = Number.MAX_SAFE_INTEGER;
    };
    video.src = url;
  });
}

async function sendParts(
  file: File,
  partSize: number,
  parts: { partNumber: number; url: string }[],
  onProgress: (sentBytes: number) => void,
): Promise<{ partNumber: number; etag: string }[]> {
  const sent = new Map<number, number>();
  const report = () => {
    let total = 0;
    sent.forEach((bytes) => (total += bytes));
    onProgress(total);
  };

  const queue = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  const done: { partNumber: number; etag: string }[] = [];
  let failed: unknown = null;

  const worker = async () => {
    for (;;) {
      if (failed) return;
      const part = queue.shift();
      if (!part) return;
      const start = (part.partNumber - 1) * partSize;
      const blob = file.slice(start, Math.min(start + partSize, file.size));
      try {
        const etag = await putWithRetry(part.url, blob, (bytes) => {
          sent.set(part.partNumber, bytes);
          report();
        });
        sent.set(part.partNumber, blob.size);
        report();
        done.push({ partNumber: part.partNumber, etag });
      } catch (error) {
        failed = error;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, queue.length) }, worker));
  if (failed) throw failed;
  return done.sort((a, b) => a.partNumber - b.partNumber);
}

async function putWithRetry(url: string, blob: Blob, onProgress: (bytes: number) => void) {
  let lastError: unknown;
  for (let attempt = 0; attempt < PART_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await wait(1000 * 2 ** (attempt - 1));
    try {
      return await putPart(url, blob, onProgress);
    } catch (error) {
      lastError = error;
      onProgress(0);
      // A 4xx other than a timeout won't get better by trying again.
      if (error instanceof PartError && error.status >= 400 && error.status < 500 && error.status !== 408) {
        break;
      }
    }
  }
  throw lastError;
}

class PartError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PartError";
    this.status = status;
  }
}

function putPart(url: string, blob: Blob, onProgress: (bytes: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new PartError(xhr.status, `Part upload failed with ${xhr.status}`));
        return;
      }
      const etag = xhr.getResponseHeader("ETag");
      if (!etag) {
        // The bucket's CORS rules must expose ETag, or the browser hides it.
        reject(new PartError(0, "The part's ETag header wasn't readable"));
        return;
      }
      resolve(etag);
    };
    xhr.onerror = () => reject(new PartError(0, "Network error"));
    xhr.ontimeout = () => reject(new PartError(0, "Timed out"));
    xhr.send(blob);
  });
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
