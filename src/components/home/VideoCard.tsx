import Link from "next/link";
import type { Video } from "@/lib/api-types";
import { formatAdded, formatLength } from "@/lib/client/format";
import { Scene, seedOf } from "@/components/Scene";

export function VideoCard({ video }: { video: Video }) {
  const processing = video.status === "processing";
  const failed = video.status === "failed";

  return (
    <Link className="hm-card" href={`/videos/${encodeURIComponent(video.id)}`} prefetch={false}>
      <span className={`gc-frame${processing || failed ? " is-proc" : ""}`}>
        <Scene seed={seedOf(video.id)} />
        {processing && <i className="gc-fbar" aria-hidden="true" />}
        {video.status === "ready" && <span className="gc-badge br">{formatLength(video.durationSec)}</span>}
      </span>
      <span className="hm-meta">
        <span className="gc-vname">{video.name}</span>
        {processing && <span className="gc-time hm-st">Processing</span>}
        {failed && <span className="gc-time hm-st is-fail">Processing failed</span>}
        {video.status === "ready" && <span className="gc-time">{formatAdded(video.createdAt)}</span>}
      </span>
    </Link>
  );
}
