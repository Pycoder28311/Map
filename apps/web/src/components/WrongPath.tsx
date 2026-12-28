import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorPageContent } from '../lib/error-page'
import { texts } from '../lib/texts'
import Button from './ui/buttons/Button'
import { MAP_H, MAP_W, WALK, wrongPathMap, X_MARK } from './ui/pixelart/wrongPathMap'

/** A dash of the path appears every … ms, then the X is stamped */
const STEP = 70
const START = 300
const ARRIVED = START + WALK.length * STEP + 100
/** The X's two strokes, in pixels from its middle */
const CROSS = Array.from({ length: 16 }, (_, i) => i - 8).flatMap((i) => [[i, i] as const, [i, -1 - i] as const])

/**
 * The page of an address that doesn't exist: a cartoon map in pixel art, open from its three folds as the map icon, straight on the page. A
 * path is walked dash by dash across it, and an X is stamped at its end (styles/wrongPath.css; there from the start with less motion).
 */
export default function WrongPath() {
  const navigate = useNavigate()
  const [paper] = useState(wrongPathMap)
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-xl p-lg">
      <svg aria-hidden className="wrong-path" viewBox={`0 0 ${MAP_W} ${MAP_H}`} shapeRendering="crispEdges">
        {paper.map(({ fill, d }) => (
          <path key={fill} fill={fill} d={d} />
        ))}
        {WALK.map(([x, y], i) => (
          <rect key={i} className="wrong-path-dash" x={x - 1} y={y - 1} width={4} height={4} style={{ animationDelay: `${START + i * STEP}ms` }} />
        ))}
        <g transform={`translate(${X_MARK.join(' ')})`}>
          <g className="wrong-path-x" style={{ animationDelay: `${ARRIVED}ms` }}>
            {CROSS.map(([x, y], i) => (
              <rect key={i} x={x - 3} y={y - 1} width={7} height={3} fill="#33202a" />
            ))}
            {CROSS.map(([x, y], i) => (
              <rect key={i} x={x - 2} y={y} width={5} height={1} fill="#c4262e" />
            ))}
            {/* the light on its left side */}
            {CROSS.map(([x, y], i) => (
              <rect key={i} x={x - 2} y={y} width={2} height={1} fill="#f0555a" />
            ))}
          </g>
        </g>
      </svg>
      <h1 className="wrong-path-title">
        {texts.wrongPath.title}
        <span className="sr-only">: {errorPageContent(404).title}</span>
      </h1>
      <Button tone="gray" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        {texts.wrongPath.back}
      </Button>
    </main>
  )
}
