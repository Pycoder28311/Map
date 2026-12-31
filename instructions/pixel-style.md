# The pixel style, and the loading hourglass

New decorative elements (a loading effect, an empty state, a badge, an illustration) are drawn in **the loading hourglass's style**.

## The style

- **Drawn in code, pixel by pixel**: a function gives each pixel's colour and `pixelPaths` (`components/ui/pixelart/pixelPaths.ts`) makes
  the SVG paths; the `<svg>` has `shapeRendering="crispEdges"`. No image files, no blur, no smooth curves or gradients: steps.
- **Big pixels**: one drawn pixel is two of the app's (`calc(2 * var(--pixel-unit))`, 4px), so they are plain to see.
- **A dark outline** one pixel wide round the whole shape (`#1f1420`), so it reads on any background.
- **Gold** for the frame, a flat colour a row, light on top: `#fff3b8` (shine), `#ffdd59`, `#e8b84a`, `#9a6f22` (shade).
- **Words and numbers**: `var(--font-pixel)`, gold, with the same dark outline made of hard `text-shadow`s (`styles/loading.css`).
- **Motion in steps** (`steps(n)`, or a new drawing every 60ms), and none that repeats with `prefers-reduced-motion`.

## The loading hourglass (`components/ui/loading`)

One loading page for the whole app, mounted in `main.tsx`: an empty screen in the page's background colour, always solid (no fades, nothing
shows through), with the hourglass in its middle. A screen says it is loading:

```tsx
if (list.status === 'loading') return <Loading />   // in place of what is still loading (draws nothing there)
useLoading(busy)                                     // or a flag: an upload, signing in
```

- It shows only when the wait passes `DELAY` (250ms), so what loads at once shows nothing. Waits that overlap or follow each other within
  `GRACE` are one wait.
- The percentage is an **estimate** from the time waited (`percentAfter`): the API doesn't say how far a request is. It reaches 100 only
  when everything is loaded, and the dust falls with it.
- Not for work the user doesn't wait for (autosaves, refreshes of what already shows), nor for a search as one types or a "Load more"
  button: those keep a small text where they are.
