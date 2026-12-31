// A pixel drawing worked out in code, as SVG paths: one path a colour, each run of a colour along a row is one rectangle. Draw them in an
// <svg shapeRendering="crispEdges"> whose viewBox is the drawing's size in pixels. A drawing for CSS instead: spriteUrl.ts.

export type PixelPath = { fill: string; d: string }

/** The paths of a drawing `width` × `height` pixels; `colourAt` gives a pixel's colour, or null for none */
export function pixelPaths(width: number, height: number, colourAt: (x: number, y: number) => string | null): PixelPath[] {
  const paths = new Map<string, string>()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; ) {
      const fill = colourAt(x, y)
      let end = x + 1
      while (end < width && colourAt(end, y) === fill) end++
      if (fill) paths.set(fill, `${paths.get(fill) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`)
      x = end
    }
  }
  return [...paths].map(([fill, d]) => ({ fill, d }))
}
