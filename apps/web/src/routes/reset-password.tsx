import { passwordSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Alert, Button, Field, Page } from '../components/ui'
import { authClient, errorMessage } from '../lib/auth-client'

/** Opened from the reset email: Better Auth redirects here with ?token=… (or ?error=INVALID_TOKEN) */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = passwordSchema.safeParse(form.get('password'))
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return setError('The passwords do not match')
    setBusy(true)
    setError(null)
    const { error } = await authClient.resetPassword({ newPassword: parsed.data, token: token! })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setDone(true)
  }

  if (!token || params.get('error'))
    return (
      <Page title="Reset password">
        <p>This link is invalid or has expired.</p>
        <Link to="/forgot-password" className="underline">Get a new link</Link>
      </Page>
    )

  return (
    <Page title="Choose a new password">
      {done ? (
        <>
          <p>Your password was changed and every device was signed out.</p>
          <Link to="/sign-in" className="underline">Sign in</Link>
        </>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <Field label="New password" name="password" type="password" autoComplete="new-password" required />
          <Field label="Repeat new password" name="confirm" type="password" autoComplete="new-password" required />
          <Button type="submit" disabled={busy} className="w-full">
            Save new password
          </Button>
        </form>
      )}
      <Alert>{error}</Alert>
    </Page>
  )
}
