/** Ícones em pixel art (SVG inline, sem dependências externas). */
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
