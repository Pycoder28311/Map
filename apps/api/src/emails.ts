// PROJECT file: the texts of the emails this app sends. Edit the wording freely.
// Every email has an HTML version and a plain-text fallback.
import type { AppConfig } from './lib/config'

type Content = { subject: string; text: string; html: string }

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

export const verifyEmail = ({ appName }: AppConfig, url: string): Content => ({
  subject: `Confirm your ${appName} email`,
  text: `Welcome to ${appName}! Open this link to confirm your email:\n\n${url}\n\nIf you didn't create an account, you can ignore this email.`,
  html: layout(appName, ['Welcome! Confirm your email to finish creating your account.'], { label: 'Confirm email', url }, "If you didn't create an account, you can ignore this email."),
})

export const resetPasswordEmail = ({ appName }: AppConfig, url: string): Content => ({
  subject: `Reset your ${appName} password`,
  text: `Open this link to choose a new password (valid for 1 hour):\n\n${url}\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same.`,
  html: layout(appName, ['Someone asked to reset your password. The link is valid for 1 hour.'], { label: 'Choose a new password', url }, "If you didn't ask for this, you can ignore this email. Your password stays the same."),
})

export const changeEmailConfirmation = ({ appName }: AppConfig, newEmail: string, url: string): Content => ({
  subject: `Confirm changing your ${appName} email`,
  text: `Someone asked to change your ${appName} email to ${newEmail}. Open this link to approve it:\n\n${url}\n\nIf this wasn't you, ignore this email and change your password.`,
  html: layout(appName, [`Someone asked to change your email to <b>${escape(newEmail)}</b>.`], { label: 'Approve the change', url }, "If this wasn't you, ignore this email and change your password."),
})

export const deleteAccountEmail = ({ appName }: AppConfig, url: string): Content => ({
  subject: `Confirm deleting your ${appName} account`,
  text: `Open this link to permanently delete your ${appName} account and its data:\n\n${url}\n\nIf you didn't ask for this, ignore this email and change your password.`,
  html: layout(appName, ['Open the link to <b>permanently delete</b> your account and its data. This cannot be undone.'], { label: 'Delete my account', url }, "If you didn't ask for this, ignore this email and change your password."),
})

export const signInCodeEmail = ({ appName }: AppConfig, code: string): Content => ({
  subject: `Your ${appName} sign-in code: ${code}`,
  text: `Your sign-in code is ${code}. It expires in 10 minutes.\n\nIf you didn't try to sign in, you can ignore this email.`,
  html: layout(appName, ['Your sign-in code is:', `<span style="font-size:28px;letter-spacing:6px;font-weight:700">${escape(code)}</span>`, 'It expires in 10 minutes.'], undefined, "If you didn't try to sign in, you can ignore this email."),
})
