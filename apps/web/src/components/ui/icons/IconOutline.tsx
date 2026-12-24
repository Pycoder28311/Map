/** The black outline of an icon beside outlined text: an SVG filter making the same four copies, 1.5px to each side, as the text's
 *  text-shadow. Used by a rule's `filter: var(--icon-outline)`, where --icon-outline is url(#id) (styles/buttons.css) */
export default function IconOutline({ id }: { id: string }) {
  const sides = [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <filter id={id} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
        <feFlood floodColor="#0c0600" />
        <feComposite in2="SourceAlpha" operator="in" result="ink" />
        {sides.map(([dx, dy], i) => (
          <feOffset key={i} in="ink" dx={dx} dy={dy} result={`side${i}`} />
        ))}
        <feMerge>
          {sides.map((_, i) => (
            <feMergeNode key={i} in={`side${i}`} />
          ))}
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </svg>
  )
}
