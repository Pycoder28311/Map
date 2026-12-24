import { useMemo, type ReactNode } from 'react'
import sky from '../../assets/dashboard-sky.jpg'
import { SKY_DIM, SKY_RATIO } from './nightBackdrop'
import { edgeStyle, useTexture } from './textures'

/**
 * The top of the Dashboard: the night sky picture across the page with a border of the picked texture pack under it (dark theme), and the page's top
 * content over it. It is as tall as the picture at this width, or as the content if that is taller, so what follows it always
 * starts under the border
 */
export default function SkyHeader({ dim = 0, children }: { dim?: number; children: ReactNode }) {
  const texture = useTexture()
  const edge = useMemo(() => edgeStyle(texture), [texture])
  const shade = 1 - (1 - SKY_DIM) * (1 - dim)
  return (
    <div className="relative grid">
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden dark:block">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `linear-gradient(rgb(0 0 0 / ${shade}), rgb(0 0 0 / ${shade})), url(${sky})` }} />
        <div className="absolute inset-x-0 bottom-0" style={edge} />
      </div>
      {/* Takes no room of its own but the picture's height */}
      <div aria-hidden className="hidden w-full self-start [grid-area:1/1] dark:block" style={{ aspectRatio: String(SKY_RATIO) }} />
      <div className="relative min-w-0 [grid-area:1/1]">{children}</div>
    </div>
  )
}
