import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import { RequireAuth } from '../components/RequireAuth'
import { MOVED_AUTH_PAGES, MovedTo, NotFound } from '../components/Routing'
import ResourceListPage from '../components/ui/resource/ResourceListPage'
import { WORKSPACE_PATH } from '../features/workspace/layout'
import Workspace from '../features/workspace/Workspace'
import { isDesktop } from '../lib/platform'
import ExploreKindPage from '../pages/Explore/ExploreKindPage'
import ExplorePage from '../pages/Explore/ExplorePage'
import HomePage from '../pages/Home/HomePage'
import InboxPage from '../pages/Inbox/InboxPage'
import ProfilePage from '../pages/Profile/ProfilePage'
import { resourcesWith } from '../resources/registry'
import Alternatives from './auth/alternatives'
import EmailCode from './auth/email-code'
import ForgotPassword from './auth/forgot-password'
import ResetPassword from './auth/reset-password'
import SignIn from './auth/sign-in'
import SignUp from './auth/sign-up'

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={isDesktop ? <Navigate to="/dashboard" replace /> : <HomePage />} />

      {/* Signed-in users only, inside the navbar + sidebar frame (RequireAuth: others go to /auth/sign-in?next=…) */}
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        {/* (the workspace too, as its one panel: the page stays as it is when a panel opens beside it) */}
        <Route path="/dashboard" element={<Workspace />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/explore/:type" element={<ExploreKindPage />} />
        {/* Each resource's list page (only /notes has one) */}
        {resourcesWith('page').map((resource) => (
          <Route key={resource.name} path={resource.surfaces.page} element={<ResourceListPage resource={resource} />} />
        ))}
        <Route path={WORKSPACE_PATH} element={<Workspace />} />
      </Route>

      {/* BackendFormat's sign-in pages (docs/plans/52). The reset link must open even when signed in on this device */}
      <Route path="/auth" element={<Navigate to="/auth/sign-in" replace />} />
      <Route path="/auth/sign-in" element={<SignIn />} />
      <Route path="/auth/sign-up" element={<SignUp />} />
      <Route path="/auth/alternatives" element={<Alternatives />} />
      <Route path="/auth/email-code" element={<EmailCode />} />
      <Route path="/auth/forgot-password" element={<ForgotPassword />} />
      <Route path="/auth/reset-password" element={<ResetPassword />} />
      {/* The account's settings are on the user page */}
      <Route path="/account" element={<MovedTo path="/profile" />} />
      <Route path="/auth/account" element={<MovedTo path="/profile" />} />
      {MOVED_AUTH_PAGES.map((page) => (
        <Route key={page} path={`/${page}`} element={<MovedTo path={`/auth/${page}`} />} />
      ))}

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
