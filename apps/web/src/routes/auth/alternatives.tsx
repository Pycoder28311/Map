import { useNavigate } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import ButtonLink from '../../components/ui/buttons/ButtonLink'
import { GoogleIcon, PasskeyIcon } from '../../components/ui/icons/icons'
import HoverInfo from '../../components/ui/overlays/HoverInfo'
import { OrDivider } from '../../features/auth/AuthParts'
import { useCaptcha } from '../../features/auth/useCaptcha'
import { useNext } from '../../features/auth/useNext'
import { appConfig as config } from '../../lib/app-config'
import { captchaHeaders, signIn, useSession } from '../../lib/auth-client'
import { signInWithPasskey } from '../../lib/passkeys'
import { isDesktop } from '../../lib/platform'
import { texts } from '../../lib/texts'
import { appUrl } from '../../lib/urls'
import { useAction } from '../../lib/use-action'

/** /auth/alternatives — Map's: the ways in without the password. Only those this deploy has (email, EMAIL_CODES, Google); no passkey or Google on the desktop */
export default function Alternatives() {
  const { refetch } = useSession()
  const navigate = useNavigate()
  const { next, withNext } = useNext()
  const a = useAction()
  const captcha = useCaptcha()
  const passkeys = !isDesktop
  const google = config.google && !isDesktop

  async function onPasskey() {
    const err = await a.run(() => signInWithPasskey(captcha.token))
    captcha.renew()
    if (err) return
    await refetch() // reload the session, or the next page would still see "signed out"
    navigate(next, { replace: true })
  }

  async function onGoogle() {
    await a.run(() =>
      signIn.social({
        provider: 'google',
        callbackURL: appUrl(next),
        errorCallbackURL: appUrl(withNext('/auth/sign-in')),
        fetchOptions: captchaHeaders(captcha.token),
      }),
    )
    captcha.renew()
  }

  return (
    <AuthLayout title={texts.alternatives.title} onBack={() => navigate(withNext('/auth/sign-in'))}>
      {config.emailCodes && (
        <>
          <HoverInfo side="top" title={texts.alternatives.withCode} text={texts.alternatives.withCodeInfo}>
            <ButtonLink tone="gray" to={withNext('/auth/email-code')}>
              {texts.alternatives.withCode}
            </ButtonLink>
          </HoverInfo>
          <OrDivider />
        </>
      )}
      {config.email && (
        <ButtonLink tone="gray" to={withNext('/auth/forgot-password')}>
          {texts.alternatives.resetPassword}
        </ButtonLink>
      )}
      {config.email && (passkeys || google) && <OrDivider />}
      {passkeys && (
        <Button tone="gray" icon={PasskeyIcon} onClick={onPasskey} disabled={a.busy || captcha.waiting}>
          {texts.signIn.withPasskey}
        </Button>
      )}
      {google && (
        <Button tone="gray" icon={GoogleIcon} onClick={onGoogle} disabled={a.busy || captcha.waiting}>
          {texts.signIn.withGoogle}
        </Button>
      )}
      <Messages error={a.error} />
      {(passkeys || google) && <Turnstile {...captcha.widget} />}
    </AuthLayout>
  )
}
