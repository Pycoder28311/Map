import { useMemo } from 'react'
import sky from '../../assets/dashboard-sky.jpg'
import DeskProps, { type DeskPropsSet } from './DeskProps'
import { horizonStyle, SKY_DIM, SKY_FADE_FROM, SKY_RATIO } from './nightBackdrop'
import { textureStyle, useTexture } from './textures'

/**
 * The Dashboard's background in the dark theme (nightBackdrop.ts): the night sky over the distant castle across the top of the page, as
 * wide as the page and a little darkened, ending at a dark horizon of hills and trees; below it the picked texture pack
 * (textures.ts: wood, stone…), equally light all the way down, a few things lying on it in the margins (DeskProps).
 * It fills its parent (the page, `relative`)
 * behind the content, which follows it in the page; the light theme keeps its plain background. Also behind an article's page (ArticlePanel),
 * darker, with no sky and nothing on the desk.
 */
export default function NightBackdrop({
  props = 'dashboard',
  sky: withSky = true,
  dim = 0,
  skyImage = sky,
}: {
  /** which things lie on the desk: the Dashboard's, an article page's, or none */
  props?: DeskPropsSet | null
  /** the sky across the top (an article's page has only the table) */
  sky?: boolean
  /** how much darker it all is (0 to 1): an article's page has its table darker, so its boxes stand out */
  dim?: number
  /** the picture across the top (default: the Dashboard's; a project's page has its own) */
  skyImage?: string
}) {
  const texture = useTexture()
  const surface = useMemo(() => textureStyle(texture), [texture])
  const horizon = useMemo(() => horizonStyle(texture.base), [texture])
  const fade = `linear-gradient(to bottom, black ${SKY_FADE_FROM * 100}%, transparent 100%)`
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block" style={{ backgroundColor: texture.base }}>
      {/* The table (the picked texture pack), under the sky */}
      <div className="absolute inset-0" style={surface} />
      {/* The sky, ending at the horizon: the hills' silhouette lies over its fading foot, solid below into the table */}
      {withSky && (
        <div className="absolute inset-x-0 top-0" style={{ aspectRatio: String(SKY_RATIO) }}>
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `linear-gradient(rgb(0 0 0 / ${SKY_DIM}), rgb(0 0 0 / ${SKY_DIM})), url(${skyImage})`,
              maskImage: fade,
              WebkitMaskImage: fade,
            }}
          />
          <div className="absolute inset-x-0" style={{ ...horizon, top: `${SKY_FADE_FROM * 100 - 4}%` }} />
          {/* Under the hills, down to the sky's foot: the table's colour, easing into the texture below */}
          <div
            className="absolute inset-x-0 bottom-0"
            style={{ top: `calc(${SKY_FADE_FROM * 100 - 4}% + ${horizon.height})`, backgroundImage: `linear-gradient(${texture.base}, ${texture.base} 40%, transparent)` }}
          />
        </div>
      )}
      {/* The things on the desk, in the margins */}
      {props && <DeskProps set={props} />}
      {dim > 0 && <div className="absolute inset-0" style={{ backgroundColor: `rgb(0 0 0 / ${dim})` }} />}
    </div>
  )
}
