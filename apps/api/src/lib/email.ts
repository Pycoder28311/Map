// Sending emails, for auth and for any feature of the site (notifications, receipts, alerts).
//
//   import { emailUser, emailAdmins } from '../lib/email'
//   import { messageEmail } from '../emails'
//   // e.g. in a CRUD hook: afterCreate: (ctx, row) =>
//   emailUser(ctx, row.userId, messageEmail(getConfig(ctx.env), { subject: 'Order received', lines: [`Order ${row.id}`] }))
//
// Rules that keep the site from being used to send spam:
//  - emailUser() sends only to the user's OWN address, and only once it is proven (Google, a reset
//    link or the confirmation link: user.emailVerified). An address someone typed at sign-up may be
//    a stranger's.
//  - emailAdmins() sends only to ADMIN_EMAILS.
//  - Never send to an address taken from a request body.
// Both run after the response (waitUntil): a slow provider never slows the request, and a failure
// is logged (status only, never the address) instead of breaking it. Without email set up
// (RESEND_API_KEY + EMAIL_FROM) they do nothing and return false.
import { eq } from 'drizzle-orm'
import type { Bindings } from '../bindings'
import { getDb } from '../db'
import { user } from '../db/schema'
import { getConfig, type AppConfig } from './config'

export type Email = { to: string; subject: string; text: string; html: string }
/** An email without its recipient: what the templates in src/emails.ts return */
export type EmailContent = Omit<Email, 'to'>

/**
 * Sends one email now through Resend's HTTP API (no SDK needed on Workers). Prefer emailUser /
 * emailAdmins. Errors carry the status code only: Resend's response can contain addresses.
 */
export async function sendEmail(config: AppConfig, email: Email) {
  if (!config.email) throw new Error('Email is not configured')
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.email.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.email.from, ...email }),
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw new Error(`Email provider failed with status ${res.status}`)
  }
}

/** What emailUser / emailAdmins need: the bindings and a way to run work after the response (CrudCtx has both) */
export type EmailCtx = { env: Bindings; waitUntil: (promise: Promise<unknown>) => void }

const logged = (p: Promise<unknown>) => p.catch((err) => console.error('email:', err instanceof Error ? err.message : err))

/**
 * Emails one user of the site at their own, proven address (1 D1 read). Returns false when email
 * isn't set up; the user missing or unproven is decided after the response (nothing is sent).
 */
export function emailUser(ctx: EmailCtx, userId: string, content: EmailContent): boolean {
  const config = getConfig(ctx.env)
  if (!config.email) return false
  ctx.waitUntil(
    logged(
      (async () => {
        const u = await getDb(ctx.env).query.user.findFirst({
          where: eq(user.id, userId),
          columns: { email: true, emailVerified: true },
        })
        if (u?.emailVerified) await sendEmail(config, { to: u.email, ...content })
      })(),
    ),
  )
  return true
}

/** Emails every address in ADMIN_EMAILS (no D1 read). False when email isn't set up or the list is empty */
export function emailAdmins(ctx: EmailCtx, content: EmailContent): boolean {
  const config = getConfig(ctx.env)
  if (!config.email || config.adminEmails.length === 0) return false
  ctx.waitUntil(logged(Promise.all(config.adminEmails.map((to) => sendEmail(config, { to, ...content })))))
  return true
}
