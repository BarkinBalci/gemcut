import Link from "next/link";

export function Mark() {
  return (
    <svg className="gc-mark" viewBox="0 0 48 48" aria-hidden="true">
      <polygon className="crown" points="8,16 18,6 18,42 8,32" />
      <polygon className="up" points="18,6 42,24 18,24" />
      <polygon className="down" points="18,24 42,24 18,42" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="gc-logo gc-wordmark">
      <Mark />
      gemcut
    </span>
  );
}

export function BrandLink({ className = "" }: { className?: string }) {
  return (
    <Link className={`gc-brand ${className}`.trim()} href="/" aria-label="gemcut home">
      <Mark />
      gemcut
    </Link>
  );
}
