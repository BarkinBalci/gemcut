// The design system's placeholder frame (Gemcut.scene), seeded so each video keeps its own picture.

function random(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function seedOf(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(hash) || 3;
}

export function Scene({ seed }: { seed: number }) {
  const r = random(seed || 3);
  let far = "M0 60";
  let near = "M0 72";
  for (let i = 0; i <= 8; i += 1) far += ` L${i * 20} ${(44 + r() * 16).toFixed(0)}`;
  for (let j = 0; j <= 6; j += 1) near += ` L${j * 27} ${(62 + r() * 14).toFixed(0)}`;
  const sunX = (30 + r() * 100).toFixed(0);

  return (
    <svg className="gc-scene" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <circle className="sun" cx={sunX} cy="30" r="11" />
      <path className="far" d={`${far} L160 90 L0 90Z`} />
      <path className="near" d={`${near} L160 90 L0 90Z`} />
    </svg>
  );
}
