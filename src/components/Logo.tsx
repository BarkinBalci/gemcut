/** The Gemcut lock-up: the mark (a cut gem whose pavilion is a play button) and the wordmark. */
export function Logo() {
  return (
    <span className="gc-logo">
      <svg className="gc-mark" viewBox="0 0 48 48" aria-hidden="true">
        <polygon className="crown" points="8,16 18,6 18,42 8,32" />
        <polygon className="up" points="18,6 42,24 18,24" />
        <polygon className="down" points="18,24 42,24 18,42" />
      </svg>
      <span className="gc-wordmark">gemcut</span>
    </span>
  );
}
