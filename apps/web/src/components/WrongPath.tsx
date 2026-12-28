import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorPageContent } from '../lib/error-page'
import { texts } from '../lib/texts'
import Button from './ui/buttons/Button'
import { MAP_H, MAP_W, WALK, wrongPathMap, X_MARK } from './ui/pixelart/wrongPathMap'

/** A dash of the path appears every … ms */
const STEP = 55
/** The X is stamped once the path has reached it */
const ARRIVED = WALK.length * STEP + 150
/** The X, in pixels from its middle: its two strokes */
const CROSS = [-4, -3, -2, -1, 0, 1, 2, 3].flatMap((i) => [[i, i] as const, [i, -1 - i] as const])
/** Specks of magic rising off the map: where (map pixels), when (s) and how long (s) */
const MOTES = Array.from({ length: 16 }, (_, i) => ({ x: (i * 53 + 11) % MAP_W, y: 30 + ((i * 37) % 62), delay: -((i * 1.7) % 6), time: 4 + ((i * 7) % 4) }))

/**
 * The page of an address that doesn't exist: an old arcane map in 16-bit pixel art, straight on the page, centred. A path is walked
 * dash by dash round the words to an X (styles/wrongPath.css: the effects; still for people who ask for less motion).
 */
export default function WrongPath() {
  const navigate = useNavigate()
  const [picture] = useState(wrongPathMap)
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-xl p-lg">
      <div className="wrong-path">
        <svg aria-hidden viewBox={`0 0 ${MAP_W} ${MAP_H}`} shapeRendering="crispEdges">
          {picture.map(({ fill, d }) => (
            <path key={fill} fill={fill} d={d} />
          ))}
          {WALK.map(([x, y], i) => (
            <rect key={i} className="wrong-path-dash" x={x - 1} y={y - 1} width={2} height={2} style={{ animationDelay: `${i * STEP}ms` }} />
          ))}
          <g transform={`translate(${X_MARK.join(' ')})`} style={{ ['--arrived' as string]: `${ARRIVED}ms` }}>
            <path className="wrong-path-ring" d="M-3 -9h6v1h-6zM-3 8h6v1h-6zM-9 -3h1v6h-1zM8 -3h1v6h-1zM-6 -8h3v1h-3zM3 -8h3v1h-3zM-6 7h3v1h-3zM3 7h3v1h-3zM-8 -6h1v3h-1zM7 -6h1v3h-1zM-8 3h1v3h-1zM7 3h1v3h-1zM-7 -7h1v1h-1zM6 -7h1v1h-1zM-7 6h1v1h-1zM6 6h1v1h-1z" />
            <g className="wrong-path-x">
              {CROSS.map(([x, y], i) => (
                <rect key={i} x={x - 1} y={y} width={3} height={2} fill="#3a0f18" />
              ))}
              {CROSS.map(([x, y], i) => (
                <rect key={i} x={x - 0.5} y={y} width={2} height={1} fill="#e0383e" />
              ))}
            </g>
          </g>
          {MOTES.map((m, i) => (
            <rect key={i} className="wrong-path-mote" x={m.x} y={m.y} width={1} height={1} style={{ animationDelay: `${m.delay}s`, animationDuration: `${m.time}s` }} />
          ))}
        </svg>
        <h1 className="wrong-path-title">
          {texts.wrongPath.title}
          <span className="sr-only">: {errorPageContent(404).title}</span>
        </h1>
      </div>
      <Button tone="gray" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        {texts.wrongPath.back}
      </Button>
    </main>
  )
}
