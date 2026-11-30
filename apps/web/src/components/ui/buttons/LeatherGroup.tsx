import { Children, type ReactNode } from 'react'

/**
 * Icon buttons that sit together on one leather tab: the leather of the Leather button (its colour, gold edge and pixel-stepped corners,
 * styles/buttons.css C4), each button in a square slot of it. A card's buttons (its ⋯, a map's zoom, a folder's +)
 */
export default function LeatherGroup({ children }: { children: ReactNode }) {
  return (
    <span className="ui-leather-group">
      {Children.toArray(children).map((child, i) => (
        <span key={i} className="ui-leather-slot">
          {child}
        </span>
      ))}
    </span>
  )
}
