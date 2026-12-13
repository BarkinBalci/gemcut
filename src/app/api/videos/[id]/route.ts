import { connection } from "next/server";

import type { GetVideoResponse } from "@/lib/api-types";
import { handle, HttpError, json } from "@/lib/server/http";
import { currentOwner } from "@/lib/server/identity";
import { presignPlayback, presignPreviews } from "@/lib/server/previews";
import { advanceProcessing } from "@/lib/server/processing";
import { getOwnedVideoRow, toVideo } from "@/lib/server/videos";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection(); // per request, never prerendered
  return handle(async () => {
    const { id } = await params;
    const owner = await currentOwner();
    let row = owner ? await getOwnedVideoRow(id, owner) : undefined;
    if (!owner || !row) throw new HttpError(404, "No such video.");

    if (row.status === "processing") {
      try {
        await advanceProcessing({ videoId: id });
        row = (await getOwnedVideoRow(id, owner)) ?? row;
      } catch (error) {
        console.error(`Advancing video ${id} failed`, error);
      }
    }

    const [playbackUrl, previews] = await Promise.all([presignPlayback(row), presignPreviews(row)]);
    return json<GetVideoResponse>({ video: toVideo(row), playbackUrl, previews });
  });
}
