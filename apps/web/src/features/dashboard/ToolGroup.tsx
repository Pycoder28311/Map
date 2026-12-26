import { Children, type ReactNode } from 'react'

/**
 * A header's tools: at rest in one box, a border round them and between each and the next; with the header stuck, each a square block of
 * wood of its own (styles/woodHeader.css)
 */
export default function ToolGroup({ children }: { children: ReactNode }) {
  return (
    <span className="wood-tools flex shrink-0 items-stretch divide-x-2 divide-[#8a6a4c] border-2 border-[#8a6a4c]">
      {Children.toArray(children).map((child, i) => (
        <span key={i} className="wood-tile flex items-center justify-center">
          {child}
        </span>
      ))}
    </span>
  )
}
