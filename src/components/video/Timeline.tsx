"use client";

import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { SearchHit, VideoPreviews } from "@/lib/api-types";
import { formatRulerLabel, formatTimecode } from "@/lib/client/format";
import { Filmstrip, Waveform } from "./Tracks";

const LABEL_STEPS_SEC = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

const Ruler = memo(function Ruler({ duration, width }: { duration: number; width: number }) {
  if (!(duration > 0) || width <= 0) return <div className="gc-ruler" aria-hidden="true" />;

  const minGap = width >= 700 ? 160 : 72;
  const major =
    LABEL_STEPS_SEC.find((step) => (step * width) / duration >= minGap) ?? LABEL_STEPS_SEC[LABEL_STEPS_SEC.length - 1];
  const parts = major % 3 === 0 ? 3 : major % 5 === 0 && major >= 10 ? 5 : 2;
  const minor = major / parts;

  const marks = [];
  for (let n = 0; n * minor < duration; n += 1) {
    const at = n * minor;
    const left = (at / duration) * 100;
    const big = n % parts === 0;
    marks.push(<i key={`t${n}`} className={`gc-tk${big ? " is-big" : ""}`} style={{ left: `${left}%` }} />);
    // Labels need about 40px; drop one that would run off the end.
    if (big && (at / duration) * width <= width - 40) {
      marks.push(
        <b key={`l${n}`} className={`gc-tl-lab${n === 0 ? " is-first" : ""}`} style={{ left: `${left}%` }}>
          {formatRulerLabel(at)}
        </b>,
      );
    }
  }
  return (
    <div className="gc-ruler" aria-hidden="true">
      {marks}
    </div>
  );
});

export function Timeline({
  duration,
  time,
  hits,
  previews,
  onSeek,
  onPlayFrom,
}: {
  duration: number;
  time: number;
  hits: readonly SearchHit[];
  previews: VideoPreviews | null;
  onSeek: (seconds: number) => void;
  onPlayFrom: (seconds: number) => void;
}) {
  const tracksRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = tracksRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const percent = (seconds: number) => (duration > 0 ? (clamp(seconds, 0, duration) / duration) * 100 : 0);

  const timeAt = (clientX: number) => {
    const rect = tracksRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return clamp((clientX - rect.left) / rect.width, 0, 1) * duration;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(duration > 0)) return;
    if ((event.target as Element).closest(".gc-hit")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbing.current = true;
    onSeek(timeAt(event.clientX));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (scrubbing.current) onSeek(timeAt(event.clientX));
  };
  const stopScrub = () => {
    scrubbing.current = false;
  };

  const hitButtons = useMemo(
    () =>
      hits.map((hit, index) => {
        const left = duration > 0 ? (clamp(hit.startSec, 0, duration) / duration) * 100 : 0;
        const span = duration > 0 ? (Math.max(0, hit.endSec - hit.startSec) / duration) * 100 : 0;
        return (
          <button
            key={`${hit.startSec}-${hit.endSec}-${index}`}
            className="gc-hit"
            type="button"
            style={{ left: `${left}%`, width: `max(${span}%, 6px)` }}
            aria-label={`Play from ${formatTimecode(hit.startSec)}`}
            onClick={() => onPlayFrom(hit.startSec)}
          />
        );
      }),
    [hits, duration, onPlayFrom],
  );

  return (
    <section className="gc-tl vp-tl" aria-label="Timeline">
      <input
        className="vh vp-seek"
        type="range"
        min={0}
        max={Math.max(duration, 0)}
        step={1}
        value={clamp(time, 0, Math.max(duration, 0))}
        aria-label="Playhead"
        aria-valuetext={`${formatTimecode(time)} of ${formatTimecode(duration)}`}
        onChange={(event) => onSeek(Number(event.currentTarget.value))}
      />
      <div
        className="vp-scrub"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopScrub}
        onPointerCancel={stopScrub}
        onLostPointerCapture={stopScrub}
      >
        <Ruler duration={duration} width={width} />
        <div className="gc-tracks" ref={tracksRef}>
          <Filmstrip duration={duration} previews={previews} />
          <Waveform audioUrl={previews?.audioUrl} />
          {hitButtons}
          <span className="gc-phd" style={{ left: `${percent(time)}%` }} aria-hidden="true">
            <b />
          </span>
        </div>
      </div>
    </section>
  );
}
