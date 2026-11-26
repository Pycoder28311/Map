import { appConfig } from '../lib/app-config'
import { authClient, captchaHeaders } from '../lib/auth-client'
import { useAction } from '../lib/use-action'
import { Messages } from './Messages'

/**
 * EMAIL_VERIFICATION on: "send the confirmation link again" for an account whose email isn't
 * confirmed yet. Needs a solved Turnstile (the server sends an email for it); `onUsed` renews it.
 */
export function ResendVerification({
  email,
  next,
  captchaToken,
  onUsed,
}: {
  email: string
  next: string
  captchaToken: string | null
  onUsed: () => void
}) {
  const a = useAction()
  async function onResend() {
    await a.run(
      () => authClient.sendVerificationEmail({ email, callbackURL: next, fetchOptions: captchaHeaders(captchaToken) }),
      'Sent. Check your inbox (and the spam folder).',
    )
    onUsed()
  }
  return (
    <>
      <p>
        <button type="button" onClick={onResend} disabled={a.busy || (!!appConfig.turnstileSiteKey && !captchaToken)}>
          Send the link again
        </button>
      </p>
      <Messages error={a.error} info={a.info} />
    </>
  )
}
