import type { CompleteUploadResponse } from "@/lib/api-types";
import { handle, HttpError, json, readJsonObject } from "@/lib/server/http";
import { completeUpload, parseCompleteUpload } from "@/lib/server/uploads";
import { isUuid } from "@/lib/server/videos";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ videoId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { videoId } = await params;
    if (!isUuid(videoId)) throw new HttpError(404, "No such video.");
    const input = parseCompleteUpload(await readJsonObject(request));
    return json<CompleteUploadResponse>(await completeUpload(videoId, input));
  });
}
