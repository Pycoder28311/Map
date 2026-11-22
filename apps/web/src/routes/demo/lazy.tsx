import { lazy } from 'react'

/** The demo pages: a separate file, downloaded only when a signed-in user opens /demo */
export const DemoRoutes = lazy(() => import('./index'))
/** The admin demo page: downloaded only when an admin opens it */
export const DemoAnnouncements = lazy(() => import('../admin/demo-announcements'))
