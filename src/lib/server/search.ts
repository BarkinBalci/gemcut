import "server-only";

import type { SearchHit } from "@/lib/api-types";

import { embedQuery } from "./bedrock";
import { SEARCH } from "./config";
import { query, toVectorLiteral } from "./db";

interface MatchRow {
  start_sec: number;
  end_sec: number;
  distance: number;
}

// The materialized CTE keeps the search exact over this video's segments. The HNSW index filters
// by video only after picking the nearest segments of every video, so it can miss this one's matches.
export async function searchVideo(videoId: string, phrase: string): Promise<SearchHit[]> {
  const embedding = await embedQuery(phrase);
  const { rows } = await query<MatchRow>(
    `with scored as materialized (
       select start_sec, end_sec,
              embedding operator(extensions.<=>) $2::extensions.vector as distance
         from public.video_segments
        where video_id = $1
     )
     select start_sec, end_sec, distance
       from scored
      where distance <= $3
      order by distance
      limit $4`,
    [videoId, toVectorLiteral(embedding), SEARCH.maxDistance, SEARCH.topK],
  );
  return mergeMatches(
    rows.map((row) => ({
      startSec: Number(row.start_sec),
      endSec: Number(row.end_sec),
      score: Math.min(1, Math.max(0, 1 - Number(row.distance))),
    })),
    SEARCH.mergeGapSec,
  );
}

export function mergeMatches(matches: SearchHit[], gapSec: number): SearchHit[] {
  const sorted = [...matches].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  const hits: SearchHit[] = [];
  for (const match of sorted) {
    const last = hits[hits.length - 1];
    if (last && match.startSec - last.endSec <= gapSec) {
      last.endSec = Math.max(last.endSec, match.endSec);
      last.score = Math.max(last.score, match.score);
    } else {
      hits.push({ ...match });
    }
  }
  return hits.map((hit) => ({
    startSec: round(hit.startSec, 3),
    endSec: round(hit.endSec, 3),
    score: round(hit.score, 4),
  }));
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
