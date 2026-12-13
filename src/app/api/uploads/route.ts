import type { CreateUploadResponse } from "@/lib/api-types";
import { handle, json, readJsonObject } from "@/lib/server/http";
import { ownerForUpload } from "@/lib/server/identity";
import { createUpload, parseCreateUpload } from "@/lib/server/uploads";

export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const input = parseCreateUpload(await readJsonObject(request));
    const owner = await ownerForUpload(request);
    return json<CreateUploadResponse>(await createUpload(input, owner), 201);
  });
}
