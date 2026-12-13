import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Video, VideoPreviews } from "@/lib/api-types";
import { getVideo, isNotFound, listVideos } from "./api";
import { onUploadComplete } from "./uploads";

const FAST_MS = 5_000;
const SLOW_MS = 60_000;

export function usePoll(task: () => Promise<unknown>, { enabled, fast }: { enabled: boolean; fast: boolean }) {
  const runTask = useEffectEvent(task);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let stopped = false;

    const schedule = () => {
      clearTimeout(timer);
      if (stopped) return;
      const visible = document.visibilityState === "visible";
      timer = setTimeout(tick, fast && visible ? FAST_MS : SLOW_MS);
    };
    const tick = async () => {
      if (busy || stopped) return;
      busy = true;
      try {
        await runTask();
      } catch {
        // The next tick tries again.
      } finally {
        busy = false;
        schedule();
      }
    };
    const onFocus = () => void tick();
    const onVisibility = () => {
      if (document.visibilityState === "visible") void tick();
      else schedule();
    };

    schedule();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, fast]);
}

function newestFirst(a: Video, b: Video) {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

export interface VideoList {
  videos: Video[] | null;
  failed: boolean;
  reload: () => Promise<void>;
}

export function useVideoList(): VideoList {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const reload = useCallback(() => {
    const ticket = ++latest.current;
    return listVideos().then(
      (data) => {
        if (ticket !== latest.current) return;
        setVideos([...data.videos].sort(newestFirst));
        setFailed(false);
      },
      (error: unknown) => {
        if (ticket !== latest.current) return;
        console.error("Couldn't load videos", error);
        setFailed(true);
      },
    );
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(
    () =>
      onUploadComplete((video) => {
        setVideos((current) => [video, ...(current ?? []).filter((v) => v.id !== video.id)].sort(newestFirst));
        void reload();
      }),
    [reload],
  );

  const anyProcessing = videos?.some((video) => video.status === "processing") ?? false;
  usePoll(reload, { enabled: true, fast: anyProcessing });

  return { videos, failed, reload };
}

export type VideoState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "failed" }
  | { kind: "ready"; video: Video; playbackUrl: string | null; previews: VideoPreviews | null };

export function useVideo(id: string) {
  const [state, setState] = useState<VideoState>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const data = await getVideo(id);
      setState({ kind: "ready", video: data.video, playbackUrl: data.playbackUrl, previews: data.previews });
      return data.playbackUrl;
    } catch (error) {
      console.error("Couldn't load the video", error);
      setState((current) =>
        current.kind === "ready" ? current : { kind: isNotFound(error) ? "missing" : "failed" },
      );
      return null;
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const busy =
    state.kind === "ready" && (state.video.status === "processing" || state.video.status === "uploading");

  usePoll(
    async () => {
      // GET /api/videos is what moves processing forward, so poll the list, not this video.
      const { videos } = await listVideos();
      const fresh = videos.find((video) => video.id === id);
      if (!fresh) return;
      // Done: load again for the playback copy and the previews.
      if (fresh.status === "ready" || fresh.status === "failed") {
        await load();
        return;
      }
      setState((current) => (current.kind === "ready" ? { ...current, video: fresh } : current));
    },
    { enabled: busy, fast: true },
  );

  return { state, reload: load };
}
