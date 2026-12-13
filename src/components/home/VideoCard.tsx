"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Video } from "@/lib/api-types";
import { formatAdded, formatLength } from "@/lib/client/format";
import { Scene, seedOf } from "@/components/Scene";

/** A real frame when there is one, else the generated Scene. */
function Poster({ url, seed }: { url: string | undefined; seed: number }) {
  // Every list poll signs a new URL for the same frame. Keep the one already showing, so the
  // picture isn't downloaded again, and move to the newest only after it fails (say, expired).
  const [src, setSrc] = useState(url);
  const [broken, setBroken] = useState(false);
  if (url && url !== src && (!src || broken)) {
    setSrc(url);
    setBroken(false);
  }

  if (!src || broken) return <Scene seed={seed} />;
  return <Image src={src} alt="" fill unoptimized onError={() => setBroken(true)} />;
}

export function VideoCard({ video }: { video: Video }) {
  const processing = video.status === "processing";
  const failed = video.status === "failed";

  return (
    <Link className="hm-card" href={`/videos/${encodeURIComponent(video.id)}`} prefetch={false}>
      <span className={`gc-frame${processing || failed ? " is-proc" : ""}`}>
        <Poster url={video.posterUrl} seed={seedOf(video.id)} />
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
