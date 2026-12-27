/** ⋯ in pixel squares, as a folder card's (features/dashboard/cards/CardMenu.tsx): three dots as far apart as they are wide, a black
 *  shade under each. In the text's colour */
export default function PixelMoreIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden className={className}>
      {[2, 10, 18].map((x) => (
        <g key={x}>
          <rect x={x} y={9} width={4} height={4} fill="currentColor" />
          <rect x={x} y={13} width={4} height={2} fill="#000" />
        </g>
      ))}
    </svg>
  )
}
