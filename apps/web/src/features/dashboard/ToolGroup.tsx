import { Children, type ReactNode } from 'react'

/**
 * A header's tools: at rest side by side, with nothing round them; with the header stuck, each a square block of
 * wood of its own (styles/woodHeader.css)
 */
export default function ToolGroup({ children }: { children: ReactNode }) {
  return (
    <span className="wood-tools flex shrink-0 items-stretch">
      {Children.toArray(children).map((child, i) => (
        <span key={i} className="wood-tile flex items-center justify-center">
          {child}
        </span>
      ))}
    </span>
  )
}
