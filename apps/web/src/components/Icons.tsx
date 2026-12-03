/** Pixel-art icons (inline SVG, no external dependencies). */
export function TreeIcon({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path
        fill="#2f7a2a"
        d="M7 1h2v2h2v2H9v1h3v2h-2v1h3v2h-3v1h4v2H2v-2h4v-1H3V9h3V8H4V6h3V5H5V3h2z"
      />
      <path fill="#6e3f20" d="M7 14h2v2H7z" />
      <path fill="#ffd24e" d="M7 0h2v2H7z" />
    </svg>
  );
}

type IconProps = { size?: number; className?: string };

/** Woodpecker (side view, facing left): red crest, black body, white cheek. */
export function WoodpeckerIcon({ size = 32, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path fill="#d9312b" d="M6 1h3v1h1v1H6z" />
      <path fill="#1c1c1c" d="M5 3h5v2h1v6h1v3h-1v1h-1v-2H9v-2H7V7H5z" />
      <path fill="#fff" d="M6 4h3v2H6zM8 8h2v2H8z" />
      <path fill="#1c1c1c" d="M6 4h1v1H6z" />
      <path fill="#ffd24e" d="M1 4h4v1H1z" />
      <path fill="#f08a24" d="M7 15h1v1H7zM9 15h1v1H9z" />
    </svg>
  );
}

/** Hand saw: red handle, steel blade with teeth (points left). */
export function SawIcon({ size = 24, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path fill="#7d1f19" d="M11 3h4v1h1v6h-1v1h-4v-1h3V5h-2v4h-1z" />
      <path fill="#c7372f" d="M11 4h3v1h-2v4h-1z" />
      <path fill="#cfd6dc" d="M1 6h10v4H2V9H1z" />
      <path fill="#8d99a3" d="M1 10h1v1H1zM3 10h1v1H3zM5 10h1v1H5zM7 10h1v1H7zM9 10h1v1H9z" />
      <path fill="#eef2f5" d="M2 6h8v1H2z" />
    </svg>
  );
}

/** Hammer, head to the left. */
export function HammerIcon({ size = 28, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path fill="#6e6e6e" d="M1 2h6v4H1z" />
      <path fill="#9a9a9a" d="M1 2h6v1H1z" />
      <path fill="#a8683a" d="M7 3h8v2H7z" />
      <path fill="#6e3f20" d="M7 5h8v1H7z" />
    </svg>
  );
}
