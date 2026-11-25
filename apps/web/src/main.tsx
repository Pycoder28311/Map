import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import App from './App'
import { ClearCacheOnUserChange } from './components/ClearCacheOnUserChange'
import { RequireAuth } from './components/RequireAuth'
import { RouteError } from './components/RouteError'
import { MovedTo, NotFound } from './components/Routing'
import { AppProvider } from './context/AppProvider'
import { queryClient } from './lib/query'
import Account from './routes/auth/account'
import ForgotPassword from './routes/auth/forgot-password'
import ResetPassword from './routes/auth/reset-password'
import SignIn from './routes/auth/sign-in'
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
  // Your pages go here. Signed-in users only: wrap in <RequireAuth>. Admins only: <RequireAdmin>
  // (components/RequireAdmin.tsx: non-admins see "Page not found", admins without a recent
  // passkey sign-in are asked for it). Big pages: lazy-load them (React.lazy + <Suspense>).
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
