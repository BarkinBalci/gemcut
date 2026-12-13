"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLink } from "@/components/Logo";
import { DropIcon, PlusIcon } from "@/components/icons";
import { claimGuestVideosFor, useAuth } from "@/lib/client/session";
import { ACCEPT, enqueueUploads, useUploads } from "@/lib/client/uploads";
import { useVideoList } from "@/lib/client/videos";
import { AccountMenu, initialOf } from "./AccountMenu";
import { Uploads } from "./Uploads";
import { VideoCard } from "./VideoCard";

// The same limits apply signed in and signed out, for now.
const LIMITS = "MP4, MOV or WebM · up to 10 min";

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

export function HomeScreen() {
  const { videos, failed, reload } = useVideoList();
  const uploads = useUploads();
  const auth = useAuth();
  const pickerRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const openPicker = () => pickerRef.current?.click();

  const closeAccount = useCallback(() => {
    setAccountOpen(false);
    avatarRef.current?.focus();
  }, []);

  // The list is per person. The first one loaded with this browser's cookies, so reload only when
  // someone signs in or out here or in another tab, or when signing in moved guest videos over.
  const userId = auth.status === "signed-in" ? auth.userId : null;
  const settled = auth.status === "signed-in" || auth.status === "signed-out";
  const listedFor = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!settled) return;
    const previous = listedFor.current;
    listedFor.current = userId;
    void (async () => {
      let claimed = 0;
      if (userId) {
        try {
          claimed = await claimGuestVideosFor(userId);
        } catch (error) {
          console.error("Moving signed-out videos to the account failed", error);
        }
      }
      if (claimed > 0 || (previous !== undefined && previous !== userId)) await reload();
    })();
  }, [settled, userId, reload]);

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
  const guestHasVideos = auth.status === "signed-out" && (library.length > 0 || uploads.length > 0);
  // Signing out in another tab closes the menu too.
  const accountEmail = accountOpen && auth.status === "signed-in" ? auth.email : null;
  const accountShown = accountEmail !== null;

  return (
    <div className="hm-page">
      <header className="gc-top">
        <BrandLink />
        <span className="gc-sp" />
        <button className="gc-btn gc-btn-primary hm-hup desk-only" type="button" onClick={openPicker}>
          <PlusIcon />
          Upload
        </button>
        {auth.status === "signed-out" && (
          <Link className="gc-btn" href="/sign-in">
            Sign in
          </Link>
        )}
        {auth.status === "signed-in" && (
          <button
            ref={avatarRef}
            className={`gc-av hm-av${accountShown ? " is-open" : ""}`}
            type="button"
            aria-label="Account"
            aria-haspopup="dialog"
            aria-expanded={accountShown}
            onClick={() => setAccountOpen((open) => !open)}
          >
            {initialOf(auth.email)}
          </button>
        )}
      </header>

      <main className="hm-main">
        <div className="hm-head">
          <h1 className="pg-h1">Videos</h1>
        </div>
        {guestHasVideos && (
          <p className="hm-guest">
            Only this browser can see these videos. <Link href="/sign-in">Sign in</Link> to keep them on all your
            devices.
          </p>
        )}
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

      {!(sheetOpen && uploads.length > 0) && !accountShown && (
        <button className="gc-fab hm-fab touch-only" type="button" aria-label="Upload a video" onClick={openPicker}>
          <PlusIcon />
          <span className="hm-fab-label" aria-hidden="true">
            Upload
          </span>
        </button>
      )}

      <Uploads items={uploads} onSheetChange={setSheetOpen} />

      {accountEmail !== null && <AccountMenu email={accountEmail} onClose={closeAccount} />}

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
