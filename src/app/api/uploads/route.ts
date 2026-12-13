import type { CreateUploadResponse } from "@/lib/api-types";
import { handle, json, readJsonObject } from "@/lib/server/http";
import { createUpload, parseCreateUpload } from "@/lib/server/uploads";

export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const input = parseCreateUpload(await readJsonObject(request));
    return json<CreateUploadResponse>(await createUpload(input), 201);
  });
}
