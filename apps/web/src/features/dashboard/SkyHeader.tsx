import { useMemo, type ReactNode } from 'react'
import sky from '../../assets/dashboard-sky.jpg'
import { SKY_DIM } from './nightBackdrop'
import { edgeStyle } from './textures'

/**
 * The top of the Dashboard: the night sky picture across the page with a stone border under it (dark theme), and the page's top
 * content over it. It is as tall as the content (the picture's foot, the castles, stays in view), so what follows it starts
 * under the border
 */
export default function SkyHeader({ dim = 0, children }: { dim?: number; children: ReactNode }) {
  const edge = useMemo(() => edgeStyle(), [])
  const shade = 1 - (1 - SKY_DIM) * (1 - dim)
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden dark:block">
        <div className="absolute inset-0 bg-cover bg-bottom" style={{ backgroundImage: `linear-gradient(rgb(0 0 0 / ${shade}), rgb(0 0 0 / ${shade})), url(${sky})` }} />
        <div className="absolute inset-x-0 bottom-0" style={edge} />
      </div>
      <div className="relative min-w-0">{children}</div>
    </div>
  )
}
