import { resolveStackIcon, resolveStackImage } from '@/data/stackIcons';

interface StackChipProps {
  tag: string;
}

// Heroicons v1 solid "tag" glyph (MIT) — used for stack tags with no
// matching brand logo (e.g. "AI SDK 5", "vector search"). Rendered in
// the chip's existing muted text color, not a brand color, since
// there's no brand to represent.
const FALLBACK_ICON_PATH =
  'M17.707 9.293a1 1 0 010 1.414l-7 7a1 1 0 01-1.414 0l-7-7A.997.997 0 012 10V5a3 3 0 013-3h5c.256 0 .512.098.707.293l7 7zM5 6a1 1 0 100-2 1 1 0 000 2z';

export function StackChip({ tag }: StackChipProps) {
  const image = resolveStackImage(tag);
  const icon = image ? null : resolveStackIcon(tag);
  return (
    <span className="project-card__chip">
      {image ? (
        <img className="project-card__chip-icon" src={image.src} alt="" aria-hidden="true" />
      ) : icon ? (
        <svg
          className="project-card__chip-icon"
          viewBox={icon.viewBox}
          fill={icon.hex}
          aria-hidden="true"
        >
          <path d={icon.path} />
        </svg>
      ) : (
        <svg
          className="project-card__chip-icon"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d={FALLBACK_ICON_PATH} />
        </svg>
      )}
      {tag}
    </span>
  );
}
