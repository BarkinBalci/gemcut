"use client";

import { useEffect, useRef, useState } from "react";
import { UPLOAD_LIMITS } from "@/lib/api-types";
import { formatLength, formatSize, formatTransfer } from "@/lib/client/format";
import { dismissUpload, isActive, retryUpload, type UploadItem } from "@/lib/client/uploads";
import { ChevronIcon, ClearIcon } from "@/components/icons";
import { Scene, seedOf } from "@/components/Scene";

export function Uploads({ items, onSheetChange }: { items: readonly UploadItem[]; onSheetChange: (open: boolean) => void }) {
  if (items.length === 0) return null;
  return (
    <>
      <UploadPanel items={items} />
      <UploadPill items={items} onSheetChange={onSheetChange} />
    </>
  );
}

function headline(items: readonly UploadItem[]) {
  const active = items.filter(isActive).length;
  if (active > 0) return { text: `${active} uploading`, failed: false };
  return { text: `${items.length} failed`, failed: true };
}

function UploadPanel({ items }: { items: readonly UploadItem[] }) {
  const [collapsed, setCollapsed] = useState(false);
  const head = headline(items);

  return (
    <section className="gc-upanel hm-upanel desk-only" aria-label="Uploads">
      <div className="gc-uhead">
        <b role="status">{head.text}</b>
        <span className="gc-sp" />
        <button
          className="gc-btn gc-btn-icon gc-btn-bare"
          type="button"
          aria-label={collapsed ? "Expand" : "Collapse"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        >
          <ChevronIcon className={`hm-chev${collapsed ? " is-up" : ""}`} />
        </button>
      </div>
      {!collapsed && (
        <div className="hm-urows">
          {items.map((item) => (
            <UploadRow key={item.key} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}

function UploadPill({ items, onSheetChange }: { items: readonly UploadItem[]; onSheetChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const pillRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const head = headline(items);

  const active = items.filter(isActive);
  const total = active.reduce((sum, item) => sum + item.sizeBytes, 0);
  const sent = active.reduce((sum, item) => sum + item.sentBytes, 0);
  const fraction = total > 0 ? sent / total : 0;

  const close = () => {
    setOpen(false);
    onSheetChange(false);
    pillRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    sheetRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        onSheetChange(false);
        pillRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onSheetChange]);

  return (
    <>
      <div className="hm-pill touch-only" role="status">
        <button
          ref={pillRef}
          className="gc-upill"
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setOpen(true);
            onSheetChange(true);
          }}
        >
          <span>
            <b className={head.failed ? "is-fail" : undefined}>{head.text}</b>
            {!head.failed && (
              <span className="gc-track">
                <i style={{ width: `${fraction * 100}%` }} />
              </span>
            )}
          </span>
        </button>
      </div>
      {open && (
        <div className="touch-only">
          <div className="hm-scrim" onClick={close} aria-hidden="true" />
          <div ref={sheetRef} className="gc-sheet hm-sheet" role="dialog" aria-modal="true" aria-label="Uploads" tabIndex={-1}>
            <span className="gc-grab" aria-hidden="true" />
            <h2 className="hm-sheet-h">{head.text}</h2>
            <div>
              {items.map((item) => (
                <UploadRow key={item.key} item={item} />
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function failureText(item: UploadItem): { label: string; detail?: string } {
  const failure = item.failure;
  switch (failure?.reason) {
    case "type":
      return { label: "Not MP4, MOV or WebM" };
    case "size":
      return { label: `Over ${formatSize(UPLOAD_LIMITS.maxSizeBytes)}`, detail: formatSize(failure.sizeBytes) };
    case "duration":
      return { label: `Over ${UPLOAD_LIMITS.maxDurationSec / 60} min`, detail: formatLength(failure.durationSec) };
    case "unreadable":
      return { label: "Can't read this video" };
    default:
      return { label: "Upload failed" };
  }
}

function UploadRow({ item }: { item: UploadItem }) {
  const failed = item.phase === "failed";
  const fraction = item.sizeBytes > 0 ? item.sentBytes / item.sizeBytes : 0;
  const failure = failed ? failureText(item) : null;

  return (
    <div className="gc-urow">
      <span className="gc-frame is-sm is-proc hm-uthumb">
        <Scene seed={seedOf(item.key)} />
      </span>
      <span className="gc-umeta">
        <span className="gc-vname">{item.name}</span>
        {item.phase === "uploading" && (
          <span className="hm-ust">
            Uploading<em>{formatTransfer(item.sentBytes, item.sizeBytes)}</em>
          </span>
        )}
        {item.phase === "waiting" && (
          <span className="hm-ust">
            Waiting<em>{formatSize(item.sizeBytes)}</em>
          </span>
        )}
        {failure && (
          <span className="hm-ust is-fail">
            {failure.label}
            {failure.detail && <em>{failure.detail}</em>}
          </span>
        )}
        {!failed && (
          <span
            className="gc-track"
            role="progressbar"
            aria-label={item.name}
            aria-valuemin={0}
            aria-valuemax={item.sizeBytes}
            aria-valuenow={item.sentBytes}
            aria-valuetext={formatTransfer(item.sentBytes, item.sizeBytes)}
          >
            <i style={{ width: `${fraction * 100}%` }} />
          </span>
        )}
      </span>
      {failed && (
        <span className="hm-uacts">
          {item.failure?.reason === "upload" && (
            <button className="gc-btn" type="button" onClick={() => retryUpload(item.key)}>
              Try again
            </button>
          )}
          <button
            className="gc-btn gc-btn-icon gc-btn-bare"
            type="button"
            aria-label={`Dismiss ${item.name}`}
            onClick={() => dismissUpload(item.key)}
          >
            <ClearIcon />
          </button>
        </span>
      )}
    </div>
  );
}
