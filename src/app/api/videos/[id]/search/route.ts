import type { SearchResponse } from "@/lib/api-types";
import { SEARCH } from "@/lib/server/config";
import { handle, HttpError, json, readJsonObject } from "@/lib/server/http";
import { currentOwner } from "@/lib/server/identity";
import { searchVideo } from "@/lib/server/search";
import { getOwnedVideoRow } from "@/lib/server/videos";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return handle(async () => {
    const { id } = await params;
    const body = await readJsonObject(request);
    if (typeof body.query !== "string") throw new HttpError(400, "query must be a string.");
    const phrase = body.query.trim();
    if (!phrase) throw new HttpError(400, "Type something to search for.");
    if (phrase.length > SEARCH.maxQueryChars) {
      throw new HttpError(400, `Keep the search under ${SEARCH.maxQueryChars} characters.`);
    }

    const owner = await currentOwner();
    const row = owner ? await getOwnedVideoRow(id, owner) : undefined;
    if (!row) throw new HttpError(404, "No such video.");
    if (row.status !== "ready") throw new HttpError(409, "This video isn't ready to search yet.");

    const hits = await searchVideo(row.id, phrase);
    return json<SearchResponse>({ hits });
  });
}
