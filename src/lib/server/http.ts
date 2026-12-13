import "server-only";

import type { ApiError } from "@/lib/api-types";

import { ConfigError } from "./config";

export class HttpError extends Error {
  readonly name = "HttpError";
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function errorResponse(status: number, message: string): Response {
  const body: ApiError = { error: message };
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export function json<T>(body: T, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "The request body must be JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "The request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

/** AWS SDK error names that mean "try again later" (after the SDK's own retries). */
const BUSY_ERRORS = new Set([
  "ThrottlingException",
  "ServiceUnavailableException",
  "ModelNotReadyException",
  "SlowDown",
  "ServiceUnavailable",
]);

export async function handle(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error.status, error.message);
    if (error instanceof ConfigError) {
      console.error(error.message);
      return errorResponse(503, error.message);
    }
    console.error(error);
    if (error instanceof Error && BUSY_ERRORS.has(error.name)) {
      return errorResponse(503, "The service is busy right now. Try again in a moment.");
    }
    return errorResponse(500, "Something went wrong on the server. Try again in a moment.");
  }
}
