import { NAME_MAX, nameSchema, passwordSchema } from '@backendformat/shared'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { SignOutIcon } from '../../components/ui/icons/icons'
import { useNavigate } from 'react-router-dom'
import { Messages } from '../../components/Messages'
import Button from '../../components/ui/buttons/Button'
import Card from '../../components/ui/Card'
import CheckField from '../../components/ui/fields/CheckField'
import TextField from '../../components/ui/fields/TextField'
import HoverLink from '../../components/ui/links/HoverLink'
import { request } from '../../lib/api/client'
import { useAdminStatus } from '../../lib/admin-status'
import { appConfig } from '../../lib/app-config'
import { authClient, errorMessage, signOut, useSession } from '../../lib/auth-client'
import { addPasskey, removePasskey } from '../../lib/passkeys'
import { isDesktop } from '../../lib/platform'
import { texts } from '../../lib/texts'
import { appUrl } from '../../lib/urls'
import { useAction } from '../../lib/use-action'

/**
 * Reads something once (and again on `reload`): BackendFormat's account page reads its lists with TanStack Query; Map has no query
 * cache (docs/plans/51), so each card asks the same Better Auth call itself
 */
function useLoad<T>(load: () => Promise<{ data: T | null; error: { code?: string; message?: string; status?: number } | null }>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(true)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let live = true
    setPending(true)
    load()
      .then((res) => {
        if (!live) return
        setData(res.data)
        setError(res.error ? errorMessage(res.error) : null)
      })
      .catch(() => live && setError(texts.errors.network))
      .finally(() => live && setPending(false))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data, error, pending, reload }
}

// No <main> here: AppLayout provides it
/**
 * /auth/account — BackendFormat's account page (docs/plans/52) in Map's look, signed-in users only: the name, passkeys, the password,
 * signed-in devices, the security log, sign out and delete. The profile page's Account card links here
 */
export default function Account() {
  const { data: session } = useSession()
  const { adminActive, passkeySession } = useAdminStatus()
  // Which sign-in methods this account has: "credential" = password, "google"
  const accounts = useLoad(() => authClient.listAccounts())
  if (!session || !accounts.data) return <p className="p-6 text-body text-fg-subtle">{accounts.error ?? texts.common.loading}</p>
  const { user } = session
  const hasPassword = accounts.data.some((acc) => acc.providerId === 'credential')
  const methods = accounts.data.map((acc) => (acc.providerId === 'credential' ? texts.account.methodPassword : acc.providerId)).join(', ')

  return (
    <div className="mx-auto flex max-w-[56rem] flex-col gap-6 px-4 py-8 pb-24 sm:px-6">
      <HoverLink to="/profile">{texts.account.back}</HoverLink>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{texts.account.title}</h1>
        <p className="text-body text-fg-muted">
          {texts.account.signedInAs} <b className="text-fg">{user.email}</b>
          {user.role === 'admin' && (adminActive ? texts.account.admin : texts.account.adminNeedsPasskey)}
        </p>
        <p className="text-small text-fg-subtle">
          {texts.account.methods} {methods}
        </p>
      </header>

      <div className="grid items-start gap-6 md:grid-cols-2">
        <Profile name={user.name} />
        {hasPassword ? <ChangePassword /> : <SetPasswordByEmail email={user.email} />}
        {/* The desktop app's webview has no passkeys (plan 46) */}
        {!isDesktop && <Passkeys hasPassword={hasPassword} passkeySession={passkeySession} isAdmin={user.role === 'admin'} />}
        <Devices currentToken={session.session.token} />
        {appConfig.securityLog && <SecurityLog />}
        <SignOutAndDelete hasPassword={hasPassword} />
      </div>
    </div>
  )
}

/** One card: a title, then its content (the profile page's look) */
function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card variant="white" className="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-1 border-b border-line pb-4">
        <h2 className="text-heading font-semibold">{title}</h2>
        {description && <p className="text-small text-fg-muted">{description}</p>}
      </div>
      {children}
    </Card>
  )
}

const row = 'flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 text-body last:border-b-0'

function Profile({ name }: { name: string }) {
  const a = useAction()
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = nameSchema.safeParse(new FormData(e.currentTarget).get('name'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    await a.run(() => authClient.updateUser({ name: parsed.data }), texts.common.saved)
  }
  return (
    <Section title={texts.account.profile}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField label={texts.common.name} name="name" defaultValue={name} maxLength={NAME_MAX} required />
        <Messages error={a.error} info={a.info} />
        <Button type="submit" disabled={a.busy} className="self-end">
          {a.busy ? texts.common.saving : texts.common.save}
        </Button>
      </form>
    </Section>
  )
}

function ChangePassword() {
  const a = useAction()
  const [signOutOthers, setSignOutOthers] = useState(true)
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
          revokeOtherSessions: signOutOthers,
        }),
      texts.account.passwordChanged,
    )
    if (!err) formEl.reset()
  }
  return (
    <Section title={texts.account.passwordTitle}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField label={texts.account.currentPassword} name="currentPassword" type="password" autoComplete="current-password" required />
        <TextField label={texts.account.newPassword} name="newPassword" type="password" autoComplete="new-password" required />
        <CheckField label={texts.account.signOutOthers} checked={signOutOthers} onChange={setSignOutOthers} />
        <Messages error={a.error} info={a.info} />
        <Button type="submit" disabled={a.busy} className="self-end">
          {texts.account.changePassword}
        </Button>
      </form>
    </Section>
  )
}

/** Map's: a Google account has no password; an emailed reset link sets one */
function SetPasswordByEmail({ email }: { email: string }) {
  const a = useAction()
  const send = () =>
    a.run(() => authClient.requestPasswordReset({ email, redirectTo: appUrl('/auth/reset-password') }), texts.account.linkSent(email))
  return (
    <Section title={texts.account.passwordTitle} description={texts.account.noPasswordYet}>
      <Messages error={a.error} info={a.info} />
      {!a.info && appConfig.email && (
        <Button variant="underline" onClick={() => void send()} disabled={a.busy} className="self-end">
          {texts.account.emailMeALink}
        </Button>
      )}
    </Section>
  )
}

function Devices({ currentToken }: { currentToken: string }) {
  const a = useAction()
  const sessions = useLoad(() => authClient.listSessions())

  return (
    <Section title={texts.account.devices}>
      {sessions.pending && !sessions.data && <p className="text-body text-fg-subtle">{texts.common.loading}</p>}
      <ul className="flex flex-col">
        {sessions.data?.map((s) => (
          <li key={s.id} className={row}>
            <span className="min-w-0 flex-1 text-small text-fg-muted">
              {s.userAgent ?? texts.account.unknownDevice} — {s.ipAddress ?? '?'} — {texts.account.since} {new Date(s.createdAt).toLocaleString()}
              {s.token === currentToken && <b className="text-fg">{texts.account.thisDevice}</b>}
            </span>
            {s.token !== currentToken && (
              <Button variant="underline" size="sm" onClick={() => void a.run(() => authClient.revokeSession({ token: s.token })).then(sessions.reload)}>
                {texts.common.signOut}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Messages error={a.error ?? sessions.error} info={a.info} />
      <Button
        tone="gray"
        disabled={a.busy}
        className="self-end"
        onClick={() => void a.run(() => authClient.revokeOtherSessions(), texts.account.othersSignedOut).then(sessions.reload)}
      >
        {texts.account.signOutAllOthers}
      </Button>
    </Section>
  )
}

function Passkeys({ hasPassword, passkeySession, isAdmin }: { hasPassword: boolean; passkeySession: boolean; isAdmin: boolean }) {
  const a = useAction()
  const passkeys = useLoad(() => authClient.passkey.listUserPasskeys())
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
    passkeys.reload()
  }

  async function onRemove(id: string) {
    let password: string | undefined
    if (askPassword) {
      password = window.prompt(texts.account.passwordToRemovePasskey) ?? undefined
      if (!password) return
    } else if (!window.confirm(texts.account.confirmRemovePasskey)) return
    await a.run(() => removePasskey({ id, password }), texts.account.passkeyRemoved)
    passkeys.reload()
  }

  return (
    <Section
      title={texts.account.passkeys}
      description={
        <>
          {texts.account.passkeysIntro}
          {isAdmin && texts.account.passkeysAdmin}
        </>
      }
    >
      {passkeys.pending && !passkeys.data && <p className="text-body text-fg-subtle">{texts.common.loading}</p>}
      {passkeys.data && passkeys.data.length > 0 && (
        <ul className="flex flex-col">
          {passkeys.data.map((p) => (
            <li key={p.id} className={row}>
              <span className="min-w-0 flex-1">
                {p.name || texts.account.passkeyDefaultName}{' '}
                <span className="text-small text-fg-muted">
                  — {texts.account.added} {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '?'}
                  {p.backedUp ? texts.account.synced : ''}
                </span>
              </span>
              <Button variant="underline" size="sm" disabled={a.busy} onClick={() => void onRemove(p.id)}>
                {texts.common.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {passkeys.data?.length === 0 && <p className="text-body text-fg-muted">{texts.account.noPasskeys}</p>}
      <form onSubmit={onAdd} className="flex flex-col gap-4">
        <TextField label={texts.account.passkeyName} name="name" maxLength={60} placeholder={texts.account.passkeyNamePlaceholder} />
        {askPassword && <TextField label={texts.common.password} name="password" type="password" autoComplete="current-password" required />}
        {!hasPassword && !passkeySession && <p className="text-small text-fg-muted">{texts.account.passkeyNeedsRecentSignIn}</p>}
        <Messages error={a.error ?? passkeys.error} info={a.info} />
        <Button type="submit" disabled={a.busy} className="self-end">
          {texts.account.addPasskey}
        </Button>
      </form>
    </Section>
  )
}

type SecurityEvent = { id: string; type: string; detail: string | null; ip: string | null; userAgent: string | null; createdAt: string }
type EventsPage = { items: SecurityEvent[]; nextBefore: number | null }

/** The account's security log (GET /api/me/events), ten at a time */
function SecurityLog() {
  const [items, setItems] = useState<SecurityEvent[]>([])
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (before: number | null) => {
    setLoading(true)
    setError(null)
    try {
      const page = await request<EventsPage>(`/api/me/events?limit=10${before ? `&before=${before}` : ''}`)
      setItems((all) => (before ? [...all, ...page.items] : page.items))
      setNextBefore(page.nextBefore)
    } catch (e) {
      setError(e instanceof Error ? e.message : texts.errors.generic)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => void load(null), [load])

  return (
    <Section title={texts.account.securityLog}>
      {loading && items.length === 0 && <p className="text-body text-fg-subtle">{texts.common.loading}</p>}
      <ul className="flex flex-col">
        {items.map((e) => (
          <li key={e.id} className={row}>
            <span className="min-w-0 flex-1">
              {texts.account.events[e.type] ?? e.type}
              {e.detail && ` (${e.detail})`}{' '}
              <span className="text-small text-fg-muted">
                — {new Date(e.createdAt).toLocaleString()} — {e.ip ?? '?'} — {e.userAgent ?? texts.account.unknownDevice}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <Messages error={error} />
      {nextBefore && (
        <Button variant="underline" disabled={loading} className="self-end" onClick={() => void load(nextBefore)}>
          {texts.common.loadMore}
        </Button>
      )}
    </Section>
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
    <Section title={texts.account.signOutOrDelete}>
      <Button tone="red" icon={SignOutIcon} className="self-start" onClick={() => void signOut().then(() => navigate('/auth/sign-in', { replace: true }))}>
        {texts.common.signOut}
      </Button>
      <form onSubmit={onDelete} className="flex flex-col gap-4 border-t border-line pt-4">
        {hasPassword ? (
          <TextField label={texts.account.passwordToDelete} name="password" type="password" autoComplete="current-password" required />
        ) : (
          <p className="text-small text-fg-muted">{texts.account.deleteNeedsRecentSignIn}</p>
        )}
        <Messages error={a.error} info={a.info} />
        <Button type="submit" tone="red" disabled={a.busy} className="self-end">
          {texts.account.deleteAccount}
        </Button>
      </form>
    </Section>
  )
}
