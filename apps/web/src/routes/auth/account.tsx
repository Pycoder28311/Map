import { nameSchema, passwordSchema } from '@backendformat/shared'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Messages } from '../../components/Messages'
import { useAdminStatus } from '../../lib/admin-status'
import { appConfig } from '../../lib/app-config'
import { api } from '../../lib/api'
import { authClient, errorMessage, signOut, useSession } from '../../lib/auth-client'
import { addPasskey, removePasskey } from '../../lib/passkeys'
import { useAction } from '../../lib/use-action'

/** /auth/account — signed-in users only (wrapped in RequireAuth) */
export default function Account() {
  const { data: session } = useSession()
  const { adminActive, passkeySession } = useAdminStatus()
  // Which sign-in methods this account has: "credential" = password, "google"
  const accounts = useQuery({
    queryKey: ['linked-accounts'],
    queryFn: async () => {
      const { data, error } = await authClient.listAccounts()
      if (error) throw new Error(errorMessage(error) ?? '')
      return data
    },
  })
  if (!session || !accounts.data) return <p>Loading…</p>
  const { user } = session
  const hasPassword = accounts.data.some((acc) => acc.providerId === 'credential')
  const methods = accounts.data.map((acc) => (acc.providerId === 'credential' ? 'password' : acc.providerId)).join(', ')

  return (
    <main>
      <p>
        <Link to="/">Home</Link>
      </p>
      <h1>Your account</h1>
      <p>
        Signed in as <b>{user.email}</b>
        {user.role === 'admin' && ' (admin)'}
      </p>
      {user.role === 'admin' && (
        <p>
          <Link to="/admin/demo-announcements">Admin: announcements (demo)</Link>
          {!adminActive && ' — need a passkey sign-in from the last 12 hours'}
        </p>
      )}
      <p>Sign-in methods: {methods}</p>

      <Profile name={user.name} />
      <Passkeys
        hasPassword={hasPassword}
        passkeySession={passkeySession}
        isAdmin={user.role === 'admin'}
      />
      {hasPassword && <ChangePassword />}
      <Devices currentToken={session.session.token} />
      {appConfig.securityLog && <SecurityLog />}
      <SignOutAndDelete hasPassword={hasPassword} />
    </main>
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
    <section>
      <h2>Profile</h2>
      <form onSubmit={onSubmit}>
        <label>
          Name <input name="name" defaultValue={name} maxLength={60} required />
        </label>{' '}
        <button type="submit" disabled={a.busy}>
          Save
        </button>
      </form>
      <Messages error={a.error} info={a.info} />
    </section>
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
    const err = await a.run(
      () =>
        authClient.changePassword({
          currentPassword: String(form.get('currentPassword')),
          newPassword: parsed.data,
          revokeOtherSessions: form.get('signOutOthers') === 'on',
        }),
      'Password changed.',
    )
    if (!err) formEl.reset()
  }
  return (
    <section>
      <h2>Password</h2>
      <form onSubmit={onSubmit}>
        <p>
          <label>
            Current password <input name="currentPassword" type="password" autoComplete="current-password" required />
          </label>
        </p>
        <p>
          <label>
            New password <input name="newPassword" type="password" autoComplete="new-password" required />
          </label>
        </p>
        <p>
          <label>
            <input type="checkbox" name="signOutOthers" defaultChecked /> Sign out my other devices
          </label>
        </p>
        <button type="submit" disabled={a.busy}>
          Change password
        </button>
      </form>
      <Messages error={a.error} info={a.info} />
    </section>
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
    <section>
      <h2>Signed-in devices</h2>
      {sessions.isPending && <p>Loading…</p>}
      <ul>
        {sessions.data?.map((s) => (
          <li key={s.id}>
            {s.userAgent ?? 'Unknown device'} — {s.ipAddress ?? '?'} — since {new Date(s.createdAt).toLocaleString()}
            {s.token === currentToken ? (
              ' (this device)'
            ) : (
              <>
                {' '}
                <button type="button" onClick={() => a.run(() => authClient.revokeSession({ token: s.token })).then(refresh)}>
                  Sign out
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={a.busy}
        onClick={() => a.run(() => authClient.revokeOtherSessions(), 'Other devices signed out.').then(refresh)}
      >
        Sign out all other devices
      </button>
      <Messages error={a.error} info={a.info} />
    </section>
  )
}

function Passkeys({ hasPassword, passkeySession, isAdmin }: { hasPassword: boolean; passkeySession: boolean; isAdmin: boolean }) {
  const queryClient = useQueryClient()
  const a = useAction()
  const passkeys = useQuery({
    queryKey: ['passkeys'],
    queryFn: async () => {
      const { data, error } = await authClient.passkey.listUserPasskeys()
      if (error) throw new Error(errorMessage(error) ?? '')
      return data
    },
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['passkeys'] })
  // A passkey sign-in never needs the password; otherwise accounts with a password give it
  const askPassword = hasPassword && !passkeySession

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const form = new FormData(formEl)
    const name = String(form.get('name') ?? '').trim().slice(0, 60) || undefined
    const password = askPassword ? String(form.get('password') ?? '') : undefined
    const err = await a.run(() => addPasskey({ name, password }), 'Passkey added.')
    if (!err) formEl.reset()
    await refresh()
  }

  async function onRemove(id: string) {
    let password: string | undefined
    if (askPassword) {
      password = window.prompt('Enter your password to remove this passkey') ?? undefined
      if (!password) return
    } else if (!window.confirm('Remove this passkey?')) return
    await a.run(() => removePasskey({ id, password }), 'Passkey removed.')
    await refresh()
  }

  return (
    <section>
      <h2>Passkeys</h2>
      <p>
        Sign in with Face ID, a fingerprint or your device PIN instead of a password.
        {isAdmin && ' Admin tools need a passkey sign-in. Add at least two (for example your phone and your computer).'}
      </p>
      {passkeys.isPending && <p>Loading…</p>}
      <ul>
        {passkeys.data?.map((p) => (
          <li key={p.id}>
            {p.name || 'Passkey'} — added {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '?'}
            {p.backedUp ? ' (synced)' : ''}{' '}
            <button type="button" disabled={a.busy} onClick={() => onRemove(p.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      {passkeys.data?.length === 0 && <p>No passkeys yet.</p>}
      <form onSubmit={onAdd}>
        <p>
          <label>
            Name (optional) <input name="name" maxLength={60} placeholder="e.g. My phone" />
          </label>
        </p>
        {askPassword && (
          <p>
            <label>
              Password <input name="password" type="password" autoComplete="current-password" required />
            </label>
          </p>
        )}
        <button type="submit" disabled={a.busy}>
          Add a passkey
        </button>
      </form>
      {!hasPassword && !passkeySession && <p>Adding or removing a passkey needs a sign-in from the last 10 minutes.</p>}
      <Messages error={a.error} info={a.info} />
    </section>
  )
}

const EVENT_LABELS: Record<string, string> = {
  sign_up: 'Account created',
  sign_in: 'Signed in',
  sign_in_failed: 'Failed sign-in attempt',
  password_changed: 'Password changed',
  password_reset: 'Password reset',
  email_verified: 'Email confirmed',
  passkey_added: 'Passkey added',
  passkey_removed: 'Passkey removed',
}

function SecurityLog() {
  const events = useInfiniteQuery({
    queryKey: ['security-events'],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      parseResponse(api.api.me.events.$get({ query: { limit: '10', ...(pageParam ? { before: String(pageParam) } : {}) } })),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  })
  const items = events.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <section>
      <h2>Security activity (last 90 days)</h2>
      {events.isPending && <p>Loading…</p>}
      <ul>
        {items.map((e) => (
          <li key={e.id}>
            {EVENT_LABELS[e.type] ?? e.type}
            {e.detail && ` (${e.detail})`} — {new Date(e.createdAt).toLocaleString()} — {e.ip ?? '?'} —{' '}
            {e.userAgent ?? 'unknown device'}
          </li>
        ))}
      </ul>
      {events.hasNextPage && (
        <button type="button" disabled={events.isFetchingNextPage} onClick={() => events.fetchNextPage()}>
          Load more
        </button>
      )}
    </section>
  )
}

function SignOutAndDelete({ hasPassword }: { hasPassword: boolean }) {
  const navigate = useNavigate()
  const a = useAction()
  async function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const password = hasPassword ? String(new FormData(e.currentTarget).get('password')) : undefined
    if (!window.confirm('Delete your account and all its data? This cannot be undone.')) return
    const err = await a.run(() => authClient.deleteUser({ ...(password ? { password } : {}), callbackURL: '/' }))
    if (!err) navigate('/', { replace: true })
  }
  return (
    <section>
      <h2>Sign out or delete</h2>
      <p>
        <button type="button" onClick={() => signOut().then(() => navigate('/', { replace: true }))}>
          Sign out
        </button>
      </p>
      <form onSubmit={onDelete}>
        {hasPassword ? (
          <p>
            <label>
              Password (to delete your account){' '}
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
          </p>
        ) : (
          <p>For safety, deleting needs a sign-in from the last 10 minutes. If it fails, sign out and in again.</p>
        )}
        <button type="submit" disabled={a.busy}>
          Delete my account
        </button>
      </form>
      <Messages error={a.error} info={a.info} />
    </section>
  )
}
