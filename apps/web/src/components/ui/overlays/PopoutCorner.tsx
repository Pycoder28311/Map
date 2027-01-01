/** One drawn pixel, in CSS */
export const PX = 'var(--pixel-unit)'

/**
 * The inner corner where a bar's popout meets the bar (or, under it, the window's edge): three steps of the app's pixel, the outline going round
 * them, so the bar's border turns into the popout's. `right`: at a popout's right side; `left`: the same, mirrored. Its first column
 * lies over the popout's own side border and its first row over the bar's line, which it covers.
 */
export default function PopoutCorner({ side, className }: { side: 'left' | 'right'; className: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 3 3"
      shapeRendering="crispEdges"
      className={`pointer-events-none absolute z-1 size-[calc(var(--pixel-unit)*3)] ${side === 'left' ? '-scale-x-100' : ''} ${className}`}
    >
      <path d="M0 0h3v1h-1v1h-1v1h-1z" fill="var(--surface)" />
      <path d="M2 1h1v1h-1zM1 2h1v1h-1z" fill="var(--bar-border)" />
    </svg>
  )
}
