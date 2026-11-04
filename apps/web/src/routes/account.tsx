import { nameSchema, passwordSchema } from '@backendformat/shared'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Alert, Button, Field, Page, Section } from '../components/ui'
import { api, usePublicConfig } from '../lib/api'
import { authClient, errorMessage, signOut, useSession } from '../lib/auth-client'

type Result = { error: { code?: string; message?: string; status?: number } | null }

/** Form state helper: busy flag + one error/info message */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  async function run(fn: () => Promise<Result>, success?: string) {
    setBusy(true)
    setError(null)
    setInfo(null)
    const { error } = await fn()
    setBusy(false)
    if (error) setError(errorMessage(error))
    else if (success) setInfo(success)
    return !error
  }
  return { busy, error, info, setError, run }
}

export default function Account() {
  const { data: session } = useSession()
  const { data: config } = usePublicConfig()
  if (!session || !config) return <Page title="Your account">Loading…</Page>
  const user = session.user

  return (
    <Page title="Your account" wide>
      <p className="text-sm">
        Signed in as <b>{user.email}</b>
        {user.role === 'admin' && <span className="ml-2 rounded bg-gray-200 px-2 py-0.5 text-xs dark:bg-gray-700">admin</span>}
        {!user.emailVerified && config.email && <span className="ml-2 text-amber-700">(email not confirmed)</span>}
      </p>
      <Profile name={user.name} />
      {config.email && <ChangeEmail />}
      <ChangePassword />
      <Devices currentToken={session.session.token} />
      <SecurityLog />
      <SignOutAndDelete emailOn={config.email} />
    </Page>
  )
}

function Profile({ name }: { name: string }) {
  const a = useAction()
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = nameSchema.safeParse(new FormData(e.currentTarget).get('name'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    await a.run(() => authClient.updateUser({ name: parsed.data }), 'Saved.')
  }
  return (
    <Section title="Profile">
      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="Name" name="name" defaultValue={name} maxLength={60} required />
        </div>
        <Button type="submit" disabled={a.busy}>Save</Button>
      </form>
      <Alert>{a.error}</Alert>
      <Alert kind="info">{a.info}</Alert>
    </Section>
  )
}

function ChangeEmail() {
  const a = useAction()
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const newEmail = String(new FormData(e.currentTarget).get('email')).trim()
    await a.run(
      () => authClient.changeEmail({ newEmail, callbackURL: '/account' }),
      'Check your CURRENT inbox: the change happens once you approve it from there.',
    )
  }
  return (
    <Section title="Email">
      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <div className="flex-1">
          <Field label="New email" name="email" type="email" autoComplete="email" required />
        </div>
        <Button type="submit" disabled={a.busy}>Change</Button>
      </form>
      <Alert>{a.error}</Alert>
      <Alert kind="info">{a.info}</Alert>
    </Section>
  )
}

function ChangePassword() {
  const a = useAction()
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const form = new FormData(formEl)
    const parsed = passwordSchema.safeParse(form.get('newPassword'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    const ok = await a.run(
      () =>
        authClient.changePassword({
          currentPassword: String(form.get('currentPassword')),
          newPassword: parsed.data,
          revokeOtherSessions: form.get('signOutOthers') === 'on',
        }),
      'Password changed.',
    )
    if (ok) formEl.reset()
  }
  return (
    <Section title="Password">
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" required />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="signOutOthers" defaultChecked /> Sign out my other devices
        </label>
        <Button type="submit" disabled={a.busy}>Change password</Button>
      </form>
      <Alert>{a.error}</Alert>
      <Alert kind="info">{a.info}</Alert>
    </Section>
  )
}

function Devices({ currentToken }: { currentToken: string }) {
  const queryClient = useQueryClient()
  const a = useAction()
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => {
      const { data, error } = await authClient.listSessions()
      if (error) throw new Error(errorMessage(error) ?? '')
      return data
    },
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['sessions'] })

  return (
    <Section title="Signed-in devices">
      {sessions.isPending && <p>Loading…</p>}
      <ul className="space-y-2">
        {sessions.data?.map((s) => (
          <li key={s.id} className="flex items-start justify-between gap-3 text-sm">
            <div>
              <p className="break-all">{s.userAgent ?? 'Unknown device'}</p>
              <p className="opacity-70">
                {s.ipAddress ?? '?'} · since {new Date(s.createdAt).toLocaleString()}
                {s.token === currentToken && ' · this device'}
              </p>
            </div>
            {s.token !== currentToken && (
              <button className="underline" onClick={() => a.run(() => authClient.revokeSession({ token: s.token })).then(refresh)}>
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
      <Button secondary disabled={a.busy} onClick={() => a.run(() => authClient.revokeOtherSessions(), 'Other devices signed out.').then(refresh)}>
        Sign out all other devices
      </Button>
      <Alert>{a.error}</Alert>
      <Alert kind="info">{a.info}</Alert>
    </Section>
  )
}

const EVENT_LABELS: Record<string, string> = {
  sign_up: 'Account created',
  sign_in: 'Signed in',
  sign_in_failed: 'Failed sign-in attempt',
  password_changed: 'Password changed',
  password_reset: 'Password reset',
  email_verified: 'Email confirmed',
}

function SecurityLog() {
  const events = useInfiniteQuery({
    queryKey: ['security-events'],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      parseResponse(
        api.api.me.events.$get({ query: { limit: '10', ...(pageParam ? { before: String(pageParam) } : {}) } }),
      ),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  })
  const items = events.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Section title="Security activity (last 90 days)">
      {events.isPending && <p>Loading…</p>}
      <ul className="space-y-2 text-sm">
        {items.map((e) => (
          <li key={e.id} className={e.type === 'sign_in_failed' ? 'text-red-700' : ''}>
            <b>{EVENT_LABELS[e.type] ?? e.type}</b>
            {e.detail && ` (${e.detail})`} · {new Date(e.createdAt).toLocaleString()}
            <span className="block break-all opacity-70">
              {e.ip ?? '?'} · {e.userAgent ?? 'unknown device'}
            </span>
          </li>
        ))}
      </ul>
      {events.hasNextPage && (
        <Button secondary disabled={events.isFetchingNextPage} onClick={() => events.fetchNextPage()}>
          Load more
        </Button>
      )}
    </Section>
  )
}

function SignOutAndDelete({ emailOn }: { emailOn: boolean }) {
  const navigate = useNavigate()
  const a = useAction()
  async function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const password = String(new FormData(e.currentTarget).get('password'))
    if (!window.confirm('Delete your account and all its data? This cannot be undone.')) return
    const ok = await a.run(
      () => authClient.deleteUser({ password, callbackURL: '/' }),
      emailOn ? 'We emailed you a link: your account is deleted once you open it.' : undefined,
    )
    if (ok && !emailOn) navigate('/', { replace: true })
  }
  return (
    <Section title="Sign out or delete">
      <Button secondary onClick={() => signOut().then(() => navigate('/', { replace: true }))}>
        Sign out
      </Button>
      <form onSubmit={onDelete} className="space-y-3 border-t border-gray-200 pt-3">
        <Field label="Password (to delete your account)" name="password" type="password" autoComplete="current-password" required />
        <Button type="submit" disabled={a.busy} className="!bg-red-700 !text-white">
          Delete my account
        </Button>
      </form>
      <Alert>{a.error}</Alert>
      <Alert kind="info">{a.info}</Alert>
    </Section>
  )
}
