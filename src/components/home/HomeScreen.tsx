"use client";

import { useEffect, useRef, useState } from "react";
import { BrandLink } from "@/components/Logo";
import { DropIcon, PlusIcon } from "@/components/icons";
import { ACCEPT, enqueueUploads, useUploads } from "@/lib/client/uploads";
import { useVideoList } from "@/lib/client/videos";
import { Uploads } from "./Uploads";
import { VideoCard } from "./VideoCard";

// The signed-out limits line: there is no sign-in yet.
const LIMITS = "MP4, MOV or WebM · up to 10 min";

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

export function HomeScreen() {
  const { videos, failed, reload } = useVideoList();
  const uploads = useUploads();
  const pickerRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const openPicker = () => pickerRef.current?.click();

  useEffect(() => {
    let depth = 0;
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) enqueueUploads(files);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // An upload in progress shows only in the uploads panel or pill on this device.
  const library = (videos ?? []).filter((video) => video.status !== "uploading");

  return (
    <div className="hm-page">
      <header className="gc-top">
        <BrandLink />
        <span className="gc-sp" />
        <button className="gc-btn gc-btn-primary hm-hup desk-only" type="button" onClick={openPicker}>
          <PlusIcon />
          Upload
        </button>
      </header>

      <main className="hm-main">
        <div className="hm-head">
          <h1 className="pg-h1">Videos</h1>
        </div>
        {videos === null && failed && (
          <div className="pg-msg">
            <p>Couldn&apos;t load your videos</p>
            <button className="gc-btn" type="button" onClick={() => void reload()}>
              Try again
            </button>
          </div>
        )}
        {videos !== null && library.length === 0 && (
          <div className="pg-msg">
            <p>No videos</p>
          </div>
        )}
        {library.length > 0 && (
          <ul className="hm-grid">
            {library.map((video) => (
              <li key={video.id}>
                <VideoCard video={video} />
              </li>
            ))}
          </ul>
        )}
      </main>

      {!(sheetOpen && uploads.length > 0) && (
        <button className="gc-fab hm-fab touch-only" type="button" aria-label="Upload a video" onClick={openPicker}>
          <PlusIcon />
          <span className="hm-fab-label" aria-hidden="true">
            Upload
          </span>
        </button>
      )}

      <Uploads items={uploads} onSheetChange={setSheetOpen} />

      <input
        ref={pickerRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) enqueueUploads(files);
        }}
      />

      {dragging && (
        <div className="gc-dropall is-page" aria-hidden="true">
          <div className="gc-dropmsg">
            <DropIcon />
            <b>Drop to upload</b>
            <span>{LIMITS}</span>
          </div>
        </div>
      )}
    </div>
  );
}
