import { lazy } from 'react'

/** The admin pages: a separate file, downloaded only when an admin opens /admin */
export const AdminHome = lazy(() => import('./index'))
