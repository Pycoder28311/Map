import { useEffect, useRef } from 'react'
import { texts } from '../lib/texts'

type TurnstileApi = {
  render: (el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void }) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let scriptLoading: Promise<void> | null = null
const loadScript = () =>
  (scriptLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error(texts.botCheck.loadFailed))
    document.head.appendChild(s)
  }))

/**
 * Cloudflare Turnstile bot check. Renders nothing when the server has it off (siteKey null).
 * A token works once: change `resetKey` after each submit to get a fresh one.
 */
export function Turnstile({ siteKey, onToken, resetKey }: { siteKey: string | null; onToken: (t: string | null) => void; resetKey?: number }) {
  const el = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)

  useEffect(() => {
    if (!siteKey || !el.current) return
    const stop = new AbortController()
    loadScript().then(() => {
      if (stop.signal.aborted || !el.current || !window.turnstile) return
      widget.current = window.turnstile.render(el.current, {
        sitekey: siteKey,
        callback: (token) => onToken(token),
        'expired-callback': () => onToken(null),
      })
    })
    return () => {
      stop.abort()
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [siteKey, onToken])

  useEffect(() => {
    if (resetKey && widget.current) {
      window.turnstile?.reset(widget.current)
      onToken(null)
    }
  }, [resetKey, onToken])

  return siteKey ? <div ref={el} /> : null
}
