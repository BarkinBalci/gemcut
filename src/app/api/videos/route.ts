import { connection } from "next/server";

import type { ListVideosResponse } from "@/lib/api-types";
import { handle, json } from "@/lib/server/http";
import { advanceProcessing } from "@/lib/server/processing";
import { listVideoRows, toVideo } from "@/lib/server/videos";

export async function GET(): Promise<Response> {
  await connection(); // per request, never prerendered
  return handle(async () => {
    try {
      await advanceProcessing();
    } catch (error) {
      console.error("Advancing processing failed", error);
    }
    const rows = await listVideoRows();
    return json<ListVideosResponse>({ videos: rows.map(toVideo) });
  });
}
