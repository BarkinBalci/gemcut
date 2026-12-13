"use client";

import Image from "next/image";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { VideoPreviews } from "@/lib/api-types";
import { levels, loadLoudness, wavePaths } from "@/lib/client/waveform";

// Cells are 4:3 at the strip's height, as the design draws them: 75 × 56 on wider screens, 64 × 48 on phones.
const CELL_ASPECT = 4 / 3;
// The design draws a waveform point about every 1.5px.
const POINT_PX = 1.5;

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

function frameAt(previews: VideoPreviews, seconds: number): string {
  const last = previews.frameUrls.length - 1;
  const index = Math.min(last, Math.max(0, Math.round(seconds / previews.frameIntervalSec)));
  return previews.frameUrls[index];
}

/** Empty cells until there are frames. Each cell shows the frame nearest its middle. */
export const Filmstrip = memo(function Filmstrip({
  duration,
  previews,
}: {
  duration: number;
  previews: VideoPreviews | null;
}) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const cells = width > 0 && height > 0 ? Math.max(1, Math.round(width / (height * CELL_ASPECT))) : 0;

  return (
    <div className="gc-film vp-film" ref={ref} aria-hidden="true">
      {Array.from({ length: cells }, (_, cell) => {
        const url = previews && duration > 0 ? frameAt(previews, ((cell + 0.5) / cells) * duration) : undefined;
        return <span key={cell}>{url && <Image src={url} alt="" fill unoptimized />}</span>;
      })}
    </div>
  );
});

/** Downloads and decodes the audio each time it mounts; empty until then, and without audio. */
export const Waveform = memo(function Waveform({ audioUrl }: { audioUrl: string | undefined }) {
  const [ref, { width }] = useSize<HTMLDivElement>();
  const [loudness, setLoudness] = useState<Float32Array | null>(null);

  useEffect(() => {
    if (!audioUrl) return;
    const controller = new AbortController();
    loadLoudness(audioUrl, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setLoudness(result);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) console.error("Couldn't draw the waveform", error);
      },
    );
    return () => controller.abort();
  }, [audioUrl]);

  const paths = useMemo(
    () => (loudness && width > 0 ? wavePaths(levels(loudness, Math.round(width / POINT_PX))) : null),
    [loudness, width],
  );

  return (
    <div className="gc-audio vp-audio" ref={ref} aria-hidden="true">
      {paths && (
        <svg viewBox="0 0 1000 40" preserveAspectRatio="none">
          <path className="gc-wf" d={paths.fill} />
          <path className="gc-wl" d={paths.line} />
        </svg>
      )}
    </div>
  );
});
