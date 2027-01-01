import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import '@fontsource-variable/inter'
// The Dashboard's headings and its sections' buttons (styles/typography.css: --font-heading)
import '@fontsource-variable/oxanium'
// The Panel button's font (the floating Create button, styles/buttons.css)
import '@fontsource/jacquard-24'
// The framed Venom button's pixel font (styles/buttons.css)
import '@fontsource/pixelify-sans/500.css'
import { AppProvider } from './context/AppContext'
import './index.css'
import { RouteError } from './components/RouteError'
import AppRoutes from './routes'
import LoadingOverlay from './components/ui/loading/LoadingOverlay'
import { applyPixelUnit } from './components/ui/pixel/frames'
import { applyRockEdge } from './components/ui/buttons/rockEdge'
import { installNumberScrub } from './components/ui/fields/numberScrub'
import { applyTheme } from './lib/theme'
import { installHolds } from './components/ui/holds'

applyTheme()
// The pixel-art unit (styles/pixelUnit.ts) and the metal frames drawn in it
applyPixelUnit()
// The Stone buttons' rocky border (components/ui/buttons/rockEdge.ts)
applyRockEdge()
installNumberScrub()
// What holds an open popover or the focus (instead of CSS :has, which lags)
installHolds()

// A data router (docs/plans/53): one route holds the app's <Routes>, and its errorElement is BackendFormat's error page for any page
// that crashes while rendering (details to the console only)
const router = createBrowserRouter([{ path: '*', element: <AppRoutes />, errorElement: <RouteError /> }])

createRoot(document.getElementById('root')!).render(
  <AppProvider>
    <RouterProvider router={router} />
    <LoadingOverlay />
  </AppProvider>,
)
