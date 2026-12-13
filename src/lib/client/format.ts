// Binary units, so the 2 GB limit (2 × 1024³ bytes) reads as "2 GB".
const MB = 1024 * 1024;
const GB = 1024 * MB;

export function formatLength(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// m:ss.t, floored so it never shows a later tenth than the video has reached.
export function formatTimecode(seconds: number): string {
  const tenths = Math.max(0, Math.floor(seconds * 10 + 1e-6));
  const m = Math.floor(tenths / 600);
  const rest = tenths - m * 600;
  const s = Math.floor(rest / 10);
  const t = rest % 10;
  return `${m}:${String(s).padStart(2, "0")}.${t}`;
}

export function formatRulerLabel(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds + 1e-6));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function formatSize(bytes: number): string {
  if (bytes >= GB) return `${trim(bytes / GB)} GB`;
  if (bytes >= 10 * MB) return `${Math.round(bytes / MB)} MB`;
  return `${trim(bytes / MB)} MB`;
}

export function formatTransfer(sent: number, total: number): string {
  if (total >= GB) return `${(sent / GB).toFixed(1)} of ${trim(total / GB)} GB`;
  if (total >= 10 * MB) return `${Math.floor(sent / MB)} of ${Math.round(total / MB)} MB`;
  return `${(sent / MB).toFixed(1)} of ${trim(total / MB)} MB`;
}

export function formatAdded(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

function trim(value: number): string {
  return value.toFixed(1).replace(/\.0$/, "");
}
