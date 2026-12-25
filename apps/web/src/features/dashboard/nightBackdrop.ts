// The Dashboard's background (NightBackdrop.tsx): at the top, the night sky over the distant castle (a crop of the old night picture,
// assets/dashboard-sky.jpg: its clouds and stars, the lit castle across the valley, the river), over a pixel-art surface (the picked
// texture pack: textures.ts), equally light all the way down. Here: the sky's sizes, the horizon and how pixel tiles are drawn. Pure.
import { PIXEL, units } from '../../styles/pixelUnit'

// ── The sizes to change ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The texture, the horizon and the desk's things were first drawn in pixels of this size (px): their lengths are in these, and what is on
 *  screen is worked out from them in the app's pixel (styles/pixelUnit.ts), the same size */
export const DRAWN_PIXEL = 5
/** The sky picture: its width ÷ height, and where (as a share of its height) it starts fading into the base, and how much darker it is
 *  made (so the greeting reads on it) */
export const SKY_RATIO = 1254 / 460
export const SKY_FADE_FROM = 0.78
export const SKY_DIM = 0.12
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const U = PIXEL
/** How many of today's pixels a first drawn one is */
export const FINER = DRAWN_PIXEL / PIXEL

/** A tile w × h pixels as a CSS url(), its pixels crisp, each `pixel` px on screen */
export const tile = (w: number, h: number, body: string, pixel = U) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w * pixel}' height='${h * pixel}' viewBox='0 0 ${w} ${h}' shape-rendering='crispEdges'>${body}</svg>`)}")`
export const rect = (x: number, y: number, w: number, h: number, fill: string) => `<rect x='${x}' y='${y}' width='${w}' height='${h}' fill='${fill}'/>`

/**
 * The horizon where the sky ends: a dark silhouette of rolling hills with a ragged treeline on them, in the page's base colour, so the sky
 * meets the table at a horizon rather than fading into it. A tile repeated across, solid below its outline
 */
export function horizonStyle(base: string): Record<string, string> {
  const W = units(160 * DRAWN_PIXEL)
  const H = units(16 * DRAWN_PIXEL)
  let body = ''
  for (let x = 0; x < W; x++) {
    const hill = 7 + 2.2 * Math.sin((2 * Math.PI * x) / W + 0.6) + 1.4 * Math.sin((2 * Math.PI * 3 * x) / W + 2)
    // trees: a jagged edge on the hills, taller now and then
    const tree = ((x * 7) % 5 === 0 ? 2 : (x * 3) % 4 === 0 ? 1 : 0) + ((x * 13) % 23 === 0 ? 2 : 0)
    const top = Math.max(0, Math.round((hill - tree) * FINER))
    body += rect(x, top, 1, H - top, base)
  }
  return { backgroundImage: tile(W, H, body), backgroundRepeat: 'repeat-x', backgroundSize: `${W * U}px ${H * U}px`, backgroundPosition: '0 0', height: `${H * U}px` }
}
