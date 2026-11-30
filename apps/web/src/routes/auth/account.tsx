import { NAME_MAX, nameSchema, passwordSchema } from '@backendformat/shared'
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
import { texts } from '../../lib/texts'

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
  if (!session || !accounts.data) return <p>{texts.common.loading}</p>
  const { user } = session
  const hasPassword = accounts.data.some((acc) => acc.providerId === 'credential')
  const methods = accounts.data.map((acc) => (acc.providerId === 'credential' ? texts.account.methodPassword : acc.providerId)).join(', ')

  return (
    <main>
      <p>
        <Link to="/">{texts.common.home}</Link>
      </p>
      <h1>{texts.account.title}</h1>
      <p>
        {texts.account.signedInAs} <b>{user.email}</b>
        {user.role === 'admin' && (adminActive ? texts.account.admin : texts.account.adminNeedsPasskey)}
      </p>
      <p>
        {texts.account.methods} {methods}
      </p>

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
    await a.run(() => authClient.updateUser({ name: parsed.data }), texts.common.saved)
  }
  return (
    <section>
      <h2>{texts.account.profile}</h2>
      <form onSubmit={onSubmit}>
        <label>
          {texts.common.name} <input name="name" defaultValue={name} maxLength={NAME_MAX} required />
        </label>{' '}
        <button type="submit" disabled={a.busy}>
          {texts.common.save}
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
      texts.account.passwordChanged,
    )
    if (!err) formEl.reset()
  }
  return (
    <section>
      <h2>{texts.account.passwordTitle}</h2>
      <form onSubmit={onSubmit}>
        <p>
          <label>
            {texts.account.currentPassword} <input name="currentPassword" type="password" autoComplete="current-password" required />
          </label>
        </p>
        <p>
          <label>
            {texts.account.newPassword} <input name="newPassword" type="password" autoComplete="new-password" required />
          </label>
        </p>
        <p>
          <label>
            <input type="checkbox" name="signOutOthers" defaultChecked /> {texts.account.signOutOthers}
          </label>
        </p>
        <button type="submit" disabled={a.busy}>
          {texts.account.changePassword}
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
      <h2>{texts.account.devices}</h2>
      {sessions.isPending && <p>{texts.common.loading}</p>}
      <ul>
        {sessions.data?.map((s) => (
          <li key={s.id}>
            {s.userAgent ?? texts.account.unknownDevice} — {s.ipAddress ?? '?'} — {texts.account.since} {new Date(s.createdAt).toLocaleString()}
            {s.token === currentToken ? (
              texts.account.thisDevice
            ) : (
              <>
                {' '}
                <button type="button" onClick={() => a.run(() => authClient.revokeSession({ token: s.token })).then(refresh)}>
                  {texts.common.signOut}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={a.busy}
        onClick={() => a.run(() => authClient.revokeOtherSessions(), texts.account.othersSignedOut).then(refresh)}
      >
        {texts.account.signOutAllOthers}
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
    const err = await a.run(() => addPasskey({ name, password }), texts.account.passkeyAdded)
    if (!err) formEl.reset()
    await refresh()
  }

  async function onRemove(id: string) {
    let password: string | undefined
    if (askPassword) {
      password = window.prompt(texts.account.passwordToRemovePasskey) ?? undefined
      if (!password) return
    } else if (!window.confirm(texts.account.confirmRemovePasskey)) return
    await a.run(() => removePasskey({ id, password }), texts.account.passkeyRemoved)
    await refresh()
  }

  return (
    <section>
      <h2>{texts.account.passkeys}</h2>
      <p>
        {texts.account.passkeysIntro}
        {isAdmin && texts.account.passkeysAdmin}
      </p>
      {passkeys.isPending && <p>{texts.common.loading}</p>}
      <ul>
        {passkeys.data?.map((p) => (
          <li key={p.id}>
            {p.name || texts.account.passkeyDefaultName} — {texts.account.added} {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '?'}
            {p.backedUp ? texts.account.synced : ''}{' '}
            <button type="button" disabled={a.busy} onClick={() => onRemove(p.id)}>
              {texts.common.remove}
            </button>
          </li>
        ))}
      </ul>
      {passkeys.data?.length === 0 && <p>{texts.account.noPasskeys}</p>}
      <form onSubmit={onAdd}>
        <p>
          <label>
            {texts.account.passkeyName} <input name="name" maxLength={60} placeholder={texts.account.passkeyNamePlaceholder} />
          </label>
        </p>
        {askPassword && (
          <p>
            <label>
              {texts.common.password} <input name="password" type="password" autoComplete="current-password" required />
            </label>
          </p>
        )}
        <button type="submit" disabled={a.busy}>
          {texts.account.addPasskey}
        </button>
      </form>
      {!hasPassword && !passkeySession && <p>{texts.account.passkeyNeedsRecentSignIn}</p>}
      <Messages error={a.error} info={a.info} />
    </section>
  )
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
      <h2>{texts.account.securityLog}</h2>
      {events.isPending && <p>{texts.common.loading}</p>}
      <ul>
        {items.map((e) => (
          <li key={e.id}>
            {texts.account.events[e.type] ?? e.type}
            {e.detail && ` (${e.detail})`} — {new Date(e.createdAt).toLocaleString()} — {e.ip ?? '?'} —{' '}
            {e.userAgent ?? texts.account.unknownDevice}
          </li>
        ))}
      </ul>
      {events.hasNextPage && (
        <button type="button" disabled={events.isFetchingNextPage} onClick={() => events.fetchNextPage()}>
          {texts.common.loadMore}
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
    if (!window.confirm(texts.account.confirmDelete)) return
    const err = await a.run(() => authClient.deleteUser({ ...(password ? { password } : {}), callbackURL: '/' }))
    if (!err) navigate('/', { replace: true })
  }
  return (
    <section>
      <h2>{texts.account.signOutOrDelete}</h2>
      <p>
        <button type="button" onClick={() => signOut().then(() => navigate('/', { replace: true }))}>
          {texts.common.signOut}
        </button>
      </p>
      <form onSubmit={onDelete}>
        {hasPassword ? (
          <p>
            <label>
              {texts.account.passwordToDelete}{' '}
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
          </p>
        ) : (
          <p>{texts.account.deleteNeedsRecentSignIn}</p>
        )}
        <button type="submit" disabled={a.busy}>
          {texts.account.deleteAccount}
        </button>
      </form>
      <Messages error={a.error} info={a.info} />
    </section>
  )
}
