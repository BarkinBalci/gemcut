type IconProps = { className?: string };

function Glyph({ d, className, viewBox = "0 0 24 24" }: IconProps & { d: string; viewBox?: string }) {
  return (
    <svg className={className} viewBox={viewBox} aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

export const PlusIcon = (p: IconProps) => <Glyph {...p} d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" />;

export const SearchIcon = (p: IconProps) => (
  <Glyph {...p} d="M10 3a7 7 0 1 0 4.2 12.6l4.6 4.6 1.4-1.4-4.6-4.6A7 7 0 0 0 10 3zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z" />
);

export const BackIcon = (p: IconProps) => <Glyph {...p} d="M15.4 4.6 16.8 6l-6 6 6 6-1.4 1.4L8 12z" />;

export const PlayIcon = (p: IconProps) => <Glyph {...p} d="M8 5v14l11-7z" />;

export const PauseIcon = (p: IconProps) => <Glyph {...p} d="M7 5h4v14H7zm6 0h4v14h-4z" />;

export const PrevFrameIcon = (p: IconProps) => <Glyph {...p} d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />;

export const NextFrameIcon = (p: IconProps) => <Glyph {...p} d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />;

export const ClearIcon = (p: IconProps) => (
  <Glyph {...p} d="M5.6 4.2 12 10.6l6.4-6.4 1.4 1.4L13.4 12l6.4 6.4-1.4 1.4L12 13.4l-6.4 6.4-1.4-1.4L10.6 12 4.2 5.6z" />
);

export const ChevronIcon = (p: IconProps) => <Glyph {...p} d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z" />;

export const DropIcon = (p: IconProps) => <Glyph {...p} d="M11 16V7.8l-3.6 3.6L6 10l6-6 6 6-1.4 1.4L13 7.8V16zm-6 4v-2h14v2z" />;
