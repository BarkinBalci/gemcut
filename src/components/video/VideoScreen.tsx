"use client";

import Link from "next/link";
import {
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import type { SearchHit, Video, VideoPreviews } from "@/lib/api-types";
import { isAbort, searchVideo } from "@/lib/client/api";
import { formatTimecode } from "@/lib/client/format";
import { useVideo } from "@/lib/client/videos";
import { BrandLink } from "@/components/Logo";
import { Scene, seedOf } from "@/components/Scene";
import { BackIcon, NextFrameIcon, PauseIcon, PlayIcon, PrevFrameIcon, SearchIcon } from "@/components/icons";
import { SearchField, type SearchState } from "./SearchField";
import { Timeline } from "./Timeline";

// The frame rate isn't known, so a step is 1/30 s.
const FRAME_SEC = 1 / 30;
// The playback URL is short-lived; on a media error, fetch a fresh one at most this often.
const URL_RETRY_MS = 30_000;

const EMPTY_SEARCH: SearchState = { query: "", count: null, failed: false };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function VideoScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <VideoPage key={id} id={id} />;
}

function VideoPage({ id }: { id: string }) {
  const { state, reload } = useVideo(id);

  if (state.kind === "ready") {
    return (
      <Workspace video={state.video} playbackUrl={state.playbackUrl} previews={state.previews} reload={reload} />
    );
  }

  return (
    <div className="vp-page">
      <TopBar />
      <main className="vp-main">
        {state.kind === "missing" && (
          <div className="pg-msg">
            <p>Video not found</p>
          </div>
        )}
        {state.kind === "failed" && (
          <div className="pg-msg">
            <p>Couldn&apos;t load this video</p>
            <button className="gc-btn" type="button" onClick={() => void reload()}>
              Try again
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

function TopBar({
  video,
  searchable = false,
  searching = false,
  onOpenSearch,
  children,
}: {
  video?: Video;
  searchable?: boolean;
  searching?: boolean;
  onOpenSearch?: () => void;
  children?: ReactNode;
}) {
  const busy = video?.status === "processing" || video?.status === "uploading";
  const failed = video?.status === "failed";
  const classes = ["gc-top", "vp-top", busy && "is-busy", searching && "is-searching"].filter(Boolean).join(" ");

  return (
    <header className={classes}>
      <BrandLink className="desk-only" />
      <span className="gc-sep desk-only" aria-hidden="true" />
      <Link className="gc-btn gc-btn-icon gc-btn-bare touch-only" href="/" aria-label="Back">
        <BackIcon />
      </Link>
      {video && (
        <span className="gc-tname">
          <h1 className="vp-name" title={video.name}>
            {video.name}
          </h1>
          {busy && (
            <span className="gc-tstat" role="status">
              Processing
            </span>
          )}
          {failed && (
            <span className="gc-tstat is-fail" role="status">
              Processing failed
            </span>
          )}
        </span>
      )}
      {children}
      <span className="gc-sp" />
      {video && (
        <button
          className="gc-btn gc-btn-icon gc-btn-bare phone-only vp-find"
          type="button"
          aria-label="Find a moment"
          disabled={!searchable}
          onClick={onOpenSearch}
        >
          <SearchIcon />
        </button>
      )}
      {busy && <i className="gc-tbar" aria-hidden="true" />}
    </header>
  );
}

function Workspace({
  video,
  playbackUrl,
  previews,
  reload,
}: {
  video: Video;
  playbackUrl: string | null;
  previews: VideoPreviews | null;
  reload: () => Promise<string | null>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const duration = mediaDuration ?? video.durationSec;

  const [search, setSearch] = useState<SearchState>(EMPTY_SEARCH);
  const [hits, setHits] = useState<readonly SearchHit[]>([]);
  const [phoneSearch, setPhoneSearch] = useState(false);
  const searchAbort = useRef<AbortController | null>(null);
  const phoneInput = useRef<HTMLInputElement>(null);

  const resumeAfterReload = useRef<{ time: number; play: boolean } | null>(null);
  const lastUrlRetry = useRef(0);

  const searchable = video.status === "ready";
  const playable = playbackUrl !== null;

  const seek = useCallback(
    (seconds: number) => {
      const element = videoRef.current;
      if (!element || !playable) return;
      const target = clamp(seconds, 0, duration > 0 ? duration : 0);
      element.currentTime = target;
      setTime(target);
    },
    [duration, playable],
  );

  const playFrom = useCallback(
    (seconds: number) => {
      seek(seconds);
      void videoRef.current?.play().catch(() => {});
    },
    [seek],
  );

  const togglePlay = () => {
    const element = videoRef.current;
    if (!element || !playable) return;
    if (element.paused || element.ended) void element.play().catch(() => {});
    else element.pause();
  };

  const step = (direction: 1 | -1) => {
    const element = videoRef.current;
    if (!element || !playable) return;
    element.pause();
    seek(element.currentTime + direction * FRAME_SEC);
  };

  // timeupdate fires only ~4 times a second; follow frames while playing for a smooth playhead.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const follow = () => {
      const element = videoRef.current;
      if (element) setTime(element.currentTime);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // Set here, not as a prop, to read the position first: a fresh URL, or the playback copy once it
  // exists, carries on from where the old one was.
  useLayoutEffect(() => {
    const element = videoRef.current;
    if (!element || playbackUrl === null || element.getAttribute("src") === playbackUrl) return;
    if (element.currentSrc && !resumeAfterReload.current) {
      resumeAfterReload.current = { time: element.currentTime, play: !element.paused };
    }
    element.src = playbackUrl;
  }, [playbackUrl]);

  // Navigating away keeps this page mounted but hidden, and a hidden video keeps playing.
  useLayoutEffect(() => {
    const element = videoRef.current;
    return () => element?.pause();
  }, []);

  const onSpace = useEffectEvent(togglePlay);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
      event.preventDefault();
      onSpace();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onLoadedMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
    const element = event.currentTarget;
    if (Number.isFinite(element.duration) && element.duration > 0) setMediaDuration(element.duration);
    const resume = resumeAfterReload.current;
    if (resume) {
      resumeAfterReload.current = null;
      element.currentTime = resume.time;
      if (resume.play) void element.play().catch(() => {});
    }
  };

  const onMediaError = (event: SyntheticEvent<HTMLVideoElement>) => {
    const element = event.currentTarget;
    const now = Date.now();
    if (now - lastUrlRetry.current < URL_RETRY_MS) return;
    lastUrlRetry.current = now;
    resumeAfterReload.current = { time: element.currentTime, play: !element.paused };
    void reload();
  };

  const clearSearch = () => {
    searchAbort.current?.abort();
    setHits([]);
    setSearch(EMPTY_SEARCH);
  };

  const changeQuery = (query: string) => {
    if (query === "") {
      clearSearch();
      return;
    }
    setSearch((current) => ({ ...current, query, failed: false }));
  };

  const runSearch = async () => {
    const query = search.query.trim();
    searchAbort.current?.abort();
    if (!query) {
      clearSearch();
      return;
    }
    const controller = new AbortController();
    searchAbort.current = controller;
    try {
      const result = await searchVideo(video.id, { query }, controller.signal);
      if (controller.signal.aborted) return;
      setHits(result.hits);
      setSearch((current) => ({ ...current, count: result.hits.length, failed: false }));
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return;
      console.error("Search failed", error);
      setHits([]);
      setSearch((current) => ({ ...current, count: null, failed: true }));
    }
  };

  useEffect(() => () => searchAbort.current?.abort(), []);

  useEffect(() => {
    if (phoneSearch) phoneInput.current?.focus();
  }, [phoneSearch]);

  const searchProps = {
    state: search,
    disabled: !searchable,
    onQueryChange: changeQuery,
    onSubmit: () => void runSearch(),
    onClear: clearSearch,
  };

  return (
    <div className="vp-page">
      <TopBar
        video={video}
        searchable={searchable}
        searching={phoneSearch}
        onOpenSearch={() => setPhoneSearch(true)}
      >
        {phoneSearch && (
          <SearchField
            {...searchProps}
            className="phone-only"
            inputRef={phoneInput}
            onBlur={() => {
              if (search.query === "" && search.count === null) setPhoneSearch(false);
            }}
            onClear={() => {
              clearSearch();
              phoneInput.current?.focus();
            }}
          />
        )}
      </TopBar>

      <main className="vp-main">
        <div className="vp-ws">
          <section className="vp-preview" aria-label="Preview">
            <div className={`gc-frame vp-viewer${playable ? "" : " is-proc"}`}>
              <video
                ref={videoRef}
                poster={previews?.frameUrls[0]}
                preload="metadata"
                playsInline
                aria-label={video.name}
                onClick={togglePlay}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onTimeUpdate={(event) => {
                  if (event.currentTarget.paused) setTime(event.currentTarget.currentTime);
                }}
                onSeeked={(event) => setTime(event.currentTarget.currentTime)}
                onLoadedMetadata={onLoadedMetadata}
                onDurationChange={(event) => {
                  const value = event.currentTarget.duration;
                  if (Number.isFinite(value) && value > 0) setMediaDuration(value);
                }}
                onError={onMediaError}
              />
              {!playable && <Scene seed={seedOf(video.id)} />}
            </div>
          </section>
        </div>

        <div className="gc-transport vp-ctrl">
          <button className="gc-btn gc-btn-icon gc-btn-bare" type="button" aria-label="Back one frame" disabled={!playable} onClick={() => step(-1)}>
            <PrevFrameIcon />
          </button>
          <button
            className="gc-btn gc-btn-icon gc-btn-bare gc-play-bare"
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            disabled={!playable}
            onClick={togglePlay}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button className="gc-btn gc-btn-icon gc-btn-bare" type="button" aria-label="Forward one frame" disabled={!playable} onClick={() => step(1)}>
            <NextFrameIcon />
          </button>
          <span className="gc-tc">
            {formatTimecode(time)}
            <span className="gc-mut"> / {formatTimecode(duration)}</span>
          </span>
          <span className="gc-sp" />
          <SearchField {...searchProps} className="not-phone" />
        </div>

        <Timeline
          duration={duration}
          time={time}
          hits={hits}
          previews={previews}
          onSeek={seek}
          onPlayFrom={playFrom}
        />
      </main>
    </div>
  );
}
