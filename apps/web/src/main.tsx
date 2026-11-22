import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import App from './App'
import { ClearCacheOnUserChange } from './components/ClearCacheOnUserChange'
import { RequireAdmin } from './components/RequireAdmin'
import { RequireAuth } from './components/RequireAuth'
import { RouteError } from './components/RouteError'
import { MovedTo, NotFound } from './components/Routing'
import { AppProvider } from './context/AppProvider'
import { queryClient } from './lib/query'
import Account from './routes/auth/account'
import ForgotPassword from './routes/auth/forgot-password'
import ResetPassword from './routes/auth/reset-password'
import SignIn from './routes/auth/sign-in'
import { AdminHome } from './routes/admin/lazy'
import { DemoAnnouncements, DemoRoutes } from './routes/demo/lazy'
import SignUp from './routes/auth/sign-up'

const routes = [
  { path: '/', element: <App /> },
  {
    path: '/auth',
    children: [
      { index: true, element: <Navigate to="/auth/sign-in" replace /> },
      { path: 'sign-in', element: <SignIn /> },
      { path: 'sign-up', element: <SignUp /> },
      { path: 'forgot-password', element: <ForgotPassword /> },
      { path: 'reset-password', element: <ResetPassword /> },
      {
        path: 'account',
        element: (
          <RequireAuth>
            <Account />
          </RequireAuth>
        ),
      },
    ],
  },
  {
    path: '/admin',
    element: (
      <RequireAdmin>
        <Suspense fallback={<p>Loading…</p>}>
          <AdminHome />
        </Suspense>
      </RequireAdmin>
    ),
  },
  {
    path: '/admin/demo-announcements',
    element: (
      <RequireAdmin>
        <Suspense fallback={<p>Loading…</p>}>
          <DemoAnnouncements />
        </Suspense>
      </RequireAdmin>
    ),
  },
  // The demo feature (docs/crud-frontend.md): signed-in users only
  {
    path: '/demo/*',
    element: (
      <RequireAuth>
        <Suspense fallback={<p>Loading…</p>}>
          <DemoRoutes />
        </Suspense>
      </RequireAuth>
    ),
  },
  ...['sign-in', 'sign-up', 'forgot-password', 'reset-password', 'account'].map((p) => ({
    path: `/${p}`,
    element: <MovedTo path={`/auth/${p}`} />,
  })),
  { path: '*', element: <NotFound /> },
]

// One parent with no address of its own: any page that crashes shows the generic error page
const router = createBrowserRouter([{ errorElement: <RouteError />, children: routes }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <ClearCacheOnUserChange />
        <RouterProvider router={router} />
      </AppProvider>
    </QueryClientProvider>
  </StrictMode>,
)
