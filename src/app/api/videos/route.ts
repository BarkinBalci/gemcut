import { connection } from "next/server";

import type { ListVideosResponse } from "@/lib/api-types";
import { handle, json } from "@/lib/server/http";
import { currentOwner } from "@/lib/server/identity";
import { presignPoster } from "@/lib/server/previews";
import { advanceProcessing } from "@/lib/server/processing";
import { listVideoRows, toVideo } from "@/lib/server/videos";

export async function GET(): Promise<Response> {
  await connection(); // per request, never prerendered
  return handle(async () => {
    const owner = await currentOwner();
    // Moves every owner's videos forward: nothing else runs on a schedule.
    try {
      await advanceProcessing();
    } catch (error) {
      console.error("Advancing processing failed", error);
    }
    const rows = owner ? await listVideoRows(owner) : [];
    const videos = await Promise.all(
      rows.map(async (row) => {
        const video = toVideo(row);
        const posterUrl = await presignPoster(row);
        return posterUrl ? { ...video, posterUrl } : video;
      }),
    );
    return json<ListVideosResponse>({ videos });
  });
}
