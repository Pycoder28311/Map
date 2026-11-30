// PROJECT file: the texts of the emails this app sends. Edit the wording freely.
// Every email has an HTML version and a plain-text fallback. Add your own with messageEmail(), or a
// function like the ones below; send them with emailUser / emailAdmins (lib/email.ts).
import type { AppConfig } from './lib/config'
import type { EmailContent } from './lib/email'

type Content = EmailContent

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

/** A simple, mobile-friendly layout. `action` is an optional button */
function layout(appName: string, lines: string[], action?: { label: string; url: string }, footer?: string) {
  const app = escape(appName)
  const button = action
    ? `<p style="margin:28px 0"><a href="${escape(action.url)}" style="background:#111;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escape(action.label)}</a></p>
       <p style="font-size:13px;color:#666">Or open this link:<br><a href="${escape(action.url)}" style="color:#666;word-break:break-all">${escape(action.url)}</a></p>`
    : ''
  return `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
  <div style="max-width:480px;margin:0 auto;padding:32px 16px">
    <div style="background:#fff;border-radius:8px;padding:28px;color:#111;line-height:1.5">
      <h1 style="font-size:20px;margin:0 0 16px">${app}</h1>
      ${lines.map((l) => `<p style="margin:0 0 12px">${l}</p>`).join('')}
      ${button}
      ${footer ? `<p style="font-size:13px;color:#666;margin-top:24px">${escape(footer)}</p>` : ''}
    </div>
  </div></body></html>`
}

// Map's wording (the texts it has always sent), in BackendFormat's form (an HTML version and a plain-text one)
export const verifyEmailEmail = ({ appName }: AppConfig, url: string): Content => ({
  subject: `Confirm your ${appName} email`,
  text: `Welcome to ${appName}! Open this link to confirm your email:\n\n${url}\n\nIf you didn't create an account, you can ignore this email.`,
  html: layout(appName, [`Welcome to ${escape(appName)}! Confirm your email to finish creating your account.`], { label: 'Confirm my email', url }, "If you didn't create an account, you can ignore this email."),
})

export const resetPasswordEmail = ({ appName }: AppConfig, url: string): Content => ({
  subject: `Reset your ${appName} password`,
  text: `Open this link to choose a new password (valid for 1 hour):\n\n${url}\n\nIf you didn't ask for this, you can ignore this email.`,
  html: layout(appName, ['Open this link to choose a new password. It is valid for 1 hour.'], { label: 'Choose a new password', url }, "If you didn't ask for this, you can ignore this email."),
})

/** Map: the 6-digit sign-in code (Better Auth's emailOTP plugin, auth/options.ts) */
export const signInCodeEmail = ({ appName }: AppConfig, otp: string): Content => ({
  subject: `Your ${appName} sign-in code`,
  text: `Your code is ${otp}. It expires in 10 minutes.\n\nIf you didn't try to sign in, you can ignore this email.`,
  html: layout(
    appName,
    [`Your code is <strong style="font-size:22px;letter-spacing:4px">${escape(otp)}</strong>`, 'It expires in 10 minutes.'],
    undefined,
    "If you didn't try to sign in, you can ignore this email.",
  ),
})

/**
 * A plain message for any feature: a subject, a few lines and an optional button. Every value is
 * escaped, so text that came from users (names, titles) can't add HTML or links of its own.
 * `action.url` must be a page of this site: build it from config.baseURL, never from user input.
 */
export function messageEmail(
  { appName }: AppConfig,
  { subject, lines, action, footer }: { subject: string; lines: string[]; action?: { label: string; url: string }; footer?: string },
): Content {
  const text = [...lines, ...(action ? ['', `${action.label}: ${action.url}`] : []), ...(footer ? ['', footer] : [])].join('\n')
  return { subject, text, html: layout(appName, lines.map(escape), action, footer) }
}
