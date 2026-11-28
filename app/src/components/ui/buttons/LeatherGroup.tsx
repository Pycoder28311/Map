import type { ReactNode } from 'react'

/**
 * Icon buttons that sit together on one leather tab: the leather of the Leather button (its colour, gold edge and pixel-stepped corners,
 * styles/buttons.css C4), each button a square in it. A book card's ⋯, and any icon beside it
 */
export default function LeatherGroup({ children }: { children: ReactNode }) {
  return <span className="ui-leather-group">{children}</span>
}
