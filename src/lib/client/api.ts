import type {
  ApiError,
  ClaimGuestVideosResponse,
  CompleteUploadRequest,
  CompleteUploadResponse,
  CreateUploadRequest,
  CreateUploadResponse,
  GetVideoResponse,
  ListVideosResponse,
  SearchRequest,
  SearchResponse,
} from "@/lib/api-types";

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 404;
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function request<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    let message = response.statusText || `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as Partial<ApiError>;
      if (typeof data.error === "string" && data.error) message = data.error;
    } catch {
      // Not JSON: keep the status text.
    }
    throw new ApiRequestError(response.status, message);
  }

  return (await response.json()) as T;
}

const videoPath = (id: string) => `/api/videos/${encodeURIComponent(id)}`;

export function createUpload(body: CreateUploadRequest, signal?: AbortSignal) {
  return request<CreateUploadResponse>("POST", "/api/uploads", body, signal);
}

export function completeUpload(videoId: string, body: CompleteUploadRequest, signal?: AbortSignal) {
  return request<CompleteUploadResponse>(
    "POST",
    `/api/uploads/${encodeURIComponent(videoId)}/complete`,
    body,
    signal,
  );
}

export function listVideos(signal?: AbortSignal) {
  return request<ListVideosResponse>("GET", "/api/videos", undefined, signal);
}

export function getVideo(id: string, signal?: AbortSignal) {
  return request<GetVideoResponse>("GET", videoPath(id), undefined, signal);
}

export function searchVideo(id: string, body: SearchRequest, signal?: AbortSignal) {
  return request<SearchResponse>("POST", `${videoPath(id)}/search`, body, signal);
}

export function claimGuestVideos() {
  return request<ClaimGuestVideosResponse>("POST", "/api/session/claim");
}
