import { useMemo, type ReactNode } from 'react'
import sky from '../../assets/dashboard-sky.jpg'
import { wallStyles } from './castleWall'
import { SKY_DIM } from './nightBackdrop'

/**
 * The top of the Dashboard: the night sky picture across the page (dark theme), its foot cut to the top of a far-off castle wall whose
 * body is the page's texture (castleWall.ts), and the page's top content over it. It is as tall as the content
 */
export default function SkyHeader({ dim = 0, children }: { dim?: number; children: ReactNode }) {
  const wall = useMemo(() => wallStyles(), [])
  const shade = 1 - (1 - SKY_DIM) * (1 - dim)
  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden dark:block">
        <div className="absolute inset-0 bg-cover bg-bottom" style={{ backgroundImage: `linear-gradient(rgb(0 0 0 / ${shade}), rgb(0 0 0 / ${shade})), url(${sky})`, ...wall.sky }} />
        <div className="absolute inset-x-0 bottom-0" style={wall.edges} />
      </div>
      <div className="relative min-w-0">{children}</div>
    </div>
  )
}
