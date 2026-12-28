import { useNavigate } from 'react-router-dom'
import { errorPageContent } from '../lib/error-page'
import { texts } from '../lib/texts'
import Button from './ui/buttons/Button'
import { MAP_H, MAP_W, PART_W, PARTS, WALK, X_MARK } from './ui/pixelart/wrongPathMap'

/** The map has unfolded (ms; styles/wrongPath.css: its two parts), then a dash of the path appears every STEP, then the X is stamped */
const UNFOLDED = 1350
const STEP = 70
const ARRIVED = UNFOLDED + WALK.length * STEP + 100
/** The X's two strokes, in pixels from its middle */
const CROSS = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].flatMap((i) => [[i, i] as const, [i, -1 - i] as const])
/** The middle part first: the outer two lie on it while folded */
const DRAWN = [
  { part: 1, className: undefined, fold: 0 },
  { part: 2, className: 'wrong-path-right', fold: 2 * PART_W },
  { part: 0, className: 'wrong-path-left', fold: PART_W },
]

/**
 * The page of an address that doesn't exist: a cartoon map, folded in three as the map icon, straight on the page. It unfolds, a path is
 * walked dash by dash across it, and an X is stamped at its end (styles/wrongPath.css; already open for people who ask for less motion).
 */
export default function WrongPath() {
  const navigate = useNavigate()
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-xl p-lg">
      <svg aria-hidden className="wrong-path" viewBox={`0 0 ${MAP_W} ${MAP_H}`} shapeRendering="crispEdges">
        {DRAWN.map(({ part, className, fold }) => (
          <g key={part} className={className} style={{ transformOrigin: `${fold}px 0` }}>
            {PARTS[part]!.map(({ fill, d }) => (
              <path key={fill} fill={fill} d={d} />
            ))}
          </g>
        ))}
        {WALK.map(([x, y], i) => (
          <rect key={i} className="wrong-path-dash" x={x - 1} y={y - 1} width={3} height={3} style={{ animationDelay: `${UNFOLDED + i * STEP}ms` }} />
        ))}
        <g transform={`translate(${X_MARK.join(' ')})`}>
          <g className="wrong-path-x" style={{ animationDelay: `${ARRIVED}ms` }}>
            {CROSS.map(([x, y], i) => (
              <rect key={i} x={x - 2} y={y - 1} width={5} height={3} fill="#33202a" />
            ))}
            {CROSS.map(([x, y], i) => (
              <rect key={i} x={x - 1} y={y} width={3} height={1} fill="#e5383b" />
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
