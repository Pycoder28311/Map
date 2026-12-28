import { useCallback, useState } from 'react'
import { appConfig } from '../../lib/app-config'

/** The bot check of a sign-in page: `<Turnstile {...captcha.widget} />`, one for every request on the page. A token works once: `renew` after each try */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  const renew = useCallback(() => setResetKey((k) => k + 1), [])
  return {
    token,
    renew,
    /** On, and not solved yet: nothing can be sent */
    waiting: !!appConfig.turnstileSiteKey && !token,
    widget: { siteKey: appConfig.turnstileSiteKey, onToken, resetKey },
  }
}
