// The ONE Better Auth configuration. Used by the Worker (auth/index.ts) and by the CLI that generates
// the auth tables (better-auth.config.ts), so the database and the code can never drift apart.
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from '@backendformat/shared'
import type { BetterAuthOptions } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api'
import { admin, captcha, haveIBeenPwned } from 'better-auth/plugins'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db'
import * as schema from '../db/schema'
import { resetPasswordEmail } from '../emails'
import type { AppConfig } from '../lib/config'
import { sendEmail, type Email } from '../lib/email'
import { logAuthEvent, signInMethod } from './events'


/**
 * How long a signed copy of the session is trusted without reading D1. Higher = fewer reads; but a
 * revoked session (sign-out elsewhere, "sign out other devices", password reset, deleted account),
 * a ban or a role change can take this long to apply to a copied cookie. 1 minute keeps that window
 * short; the cost is at most one session read (2 indexed rows) per active user per minute.
 */
const SESSION_COOKIE_CACHE_SECONDS = 60

/**
 * The ONLY email this site sends is the password-reset link. Sign-up and sign-in never send email
 * (no confirmation link, no sign-in code), so these Better Auth routes are always switched off.
 */
const NEVER_USED_PATHS = [
  '/send-verification-email', // confirmation links
  '/verify-email',
  '/change-email', // needs a confirmation email
  '/delete-user/callback', // deleting is confirmed with the password instead of an email
]

/** Routes that need email to be configured (RESEND_API_KEY + EMAIL_FROM) */
const EMAIL_PATHS = ['/request-password-reset', '/reset-password']

export type AuthDeps = {
  config: AppConfig
  db: Db
  /** Runs work after the response is sent (Cloudflare's waitUntil) */
  background: (promise: Promise<unknown>) => void
  /** The per-email rate limit (AUTH_EMAIL): true while `key` is under its limit. Absent in the CLI */
  emailLimit?: (key: string) => Promise<boolean>
}

/** Actions that name an account by email: 5/min per email, against many-IP attacks */
const EMAIL_LIMITED_PATHS = new Set(['/sign-in/email', '/sign-up/email', '/request-password-reset'])

/** A user's name as stored: trimmed, 1–60 characters */
function checkedName(name: string) {
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > NAME_MAX) {
    throw new APIError('BAD_REQUEST', { message: `The name must have 1 to ${NAME_MAX} characters` })
  }
  return trimmed
}

/** Longest profile-image address stored. Google's picture addresses are ~100 characters */
const IMAGE_MAX = 500

/**
 * A profile image is only ever a short https address (or null). Without this, update-user stores
 * whatever string it gets: megabytes per user (D1 storage, and every /api/me read returns it) or
 * `javascript:` / `data:` values the website would one day put in an <img src>.
 */
function isValidImage(image: unknown): image is string | null {
  return image === null || (typeof image === 'string' && image.length <= IMAGE_MAX && image.startsWith('https://'))
}

export function authOptions({ config, db, background, emailLimit }: AuthDeps) {
  const emailOn = config.email !== null

  /**
   * Emails are sent in the background, so every answer takes the same time whether or not an
   * account exists (no "timing" way to discover accounts) and a slow provider never slows sign-up.
   */
  const send = (email: Email) =>
    background(
      sendEmail(config, email).catch((err) => console.error(err instanceof Error ? err.message : err)),
    )
  const log = (event: Parameters<typeof logAuthEvent>[1]) => background(logAuthEvent(db, event))

  const isAdminEmail = (email: string) => config.adminEmails.includes(email.trim().toLowerCase())

  return {
    appName: config.appName,
    baseURL: config.baseURL,
    basePath: '/api/auth',
    secret: undefined, // set by auth/index.ts from the BETTER_AUTH_SECRET secret
    trustedOrigins: [config.origin],
    database: drizzleAdapter(db, { provider: 'sqlite', schema, transaction: false }),

    // Better Auth's own limiter keeps counts in memory, which isn't shared between Worker instances.
    // middleware/rate-limit.ts uses Cloudflare's rate-limit bindings instead.
    rateLimit: { enabled: false },
    disabledPaths: [...NEVER_USED_PATHS, ...(emailOn ? [] : EMAIL_PATHS)],

    emailAndPassword: {
      enabled: true,
      // Sign-up signs in right away: no confirmation email (see NEVER_USED_PATHS)
      requireEmailVerification: false,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true, // a reset signs out every device
      ...(emailOn && {
        sendResetPassword: async ({ user, url }) => send({ to: user.email, ...resetPasswordEmail(config, url) }),
      }),
      onPasswordReset: async ({ user }, request) => {
        log({ userId: user.id, type: 'password_reset', ...requestInfo(request) })
        // The reset link was opened from this inbox, which proves the email belongs to the user — the
        // same proof a confirmation link gives. It lets ADMIN_EMAILS and Google linking work.
        if (!user.emailVerified) {
          await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id))
          log({ userId: user.id, type: 'email_verified', detail: 'reset-link', ...requestInfo(request) })
        }
      },
    },

    ...(config.google && {
      socialProviders: {
        google: {
          clientId: config.google.clientId,
          clientSecret: config.google.clientSecret,
          prompt: 'select_account' as const,
        },
      },
    }),

    account: {
      accountLinking: {
        enabled: true,
        // Only Google (verified emails) may be linked to an existing account with the same email
        trustedProviders: ['google'],
        allowDifferentEmails: false,
      },
    },

    user: {
      // Changing the email needs a confirmation email, which this site doesn't send
      changeEmail: { enabled: false },
      // Deleting needs the password (or, for Google-only accounts, a sign-in from the last 10 minutes)
      deleteUser: { enabled: true },
    },

    session: {
      expiresIn: 7 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60, // extended at most once a day (fewer writes)
      freshAge: 10 * 60, // sensitive actions need a sign-in from the last 10 minutes
      cookieCache: { enabled: true, maxAge: SESSION_COOKIE_CACHE_SECONDS },
    },

    advanced: {
      useSecureCookies: !config.isDev,
      // The site and the API share one origin, so 'lax' is enough and the browser itself refuses
      // to send the cookie on cross-site requests (a second layer behind middleware/csrf.ts)
      defaultCookieAttributes: { sameSite: 'lax', httpOnly: true, secure: !config.isDev },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      backgroundTasks: { handler: background },
    },

    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              name: user.name.trim().slice(0, NAME_MAX) || 'User', // a long Google name must not block sign-in
              // an invalid image is dropped, not refused, so a strange Google picture never blocks sign-in
              image: user.image === undefined || isValidImage(user.image) ? user.image : null,
              ...(user.emailVerified && isAdminEmail(user.email) ? { role: 'admin' } : {}),
            },
          }),
          after: async (user, ctx) =>
            log({ userId: user.id, type: 'sign_up', detail: signInMethod(ctx?.path), ...requestInfo(ctx?.request) }),
        },
        update: {
          before: async (data) => {
            if (data.image !== undefined && !isValidImage(data.image)) {
              throw new APIError('BAD_REQUEST', {
                message: `The image must be an https:// address of at most ${IMAGE_MAX} characters`,
              })
            }
            return typeof data.name === 'string' ? { data: { ...data, name: checkedName(data.name) } } : { data }
          },
        },
      },
      session: {
        create: {
          after: async (session, ctx) => {
            log({
              userId: session.userId,
              type: 'sign_in',
              detail: signInMethod(ctx?.path),
              ip: session.ipAddress,
              userAgent: session.userAgent,
            })
            // ADMIN_EMAILS: a verified user with a listed email becomes admin (1 read, only when the list is set)
            if (config.adminEmails.length > 0) {
              const u = await db.query.user.findFirst({
                where: eq(schema.user.id, session.userId),
                columns: { email: true, emailVerified: true, role: true },
              })
              if (u && u.emailVerified && u.role !== 'admin' && isAdminEmail(u.email)) {
                await db.update(schema.user).set({ role: 'admin' }).where(eq(schema.user.id, session.userId))
              }
            }
          },
        },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Per-email limit. It runs here, AFTER the Turnstile check (the captcha plugin runs before
        // every hook), so only attempts with a solved Turnstile count. Counted earlier, an attacker
        // could lock the owner out by sending 5 attempts a minute without ever solving one.
        if (emailLimit && EMAIL_LIMITED_PATHS.has(ctx.path) && typeof ctx.body?.email === 'string') {
          // the same normalization Better Auth uses, so " Victim@X.com " and "victim@x.com" share one counter
          const email = ctx.body.email.trim().toLowerCase()
          if (!(await emailLimit(`${email}:/api/auth${ctx.path}`))) {
            throw new APIError(
              'TOO_MANY_REQUESTS',
              { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please wait a minute and try again.' },
              { 'Retry-After': '60' },
            )
          }
        }
        // Better Auth deletes an account WITHOUT a password when the session is under 10 minutes old
        // (freshAge). Then a stolen cookie could delete the account. Accounts that have a password
        // must always give it; Google-only accounts (no password) keep the 10-minute rule.
        if (ctx.path === '/delete-user' && !ctx.body?.password) {
          const session = await getSessionFromCtx(ctx)
          if (!session) return // Better Auth answers 401 itself
          const hasPassword = await db.query.account.findFirst({
            where: and(eq(schema.account.userId, session.user.id), eq(schema.account.providerId, 'credential')),
            columns: { id: true },
          })
          if (hasPassword) {
            throw new APIError('BAD_REQUEST', { message: 'Enter your password to delete the account' })
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const failed = isAPIError(ctx.context.returned)
        // Failed sign-ins go to the account's log (1 read to find it), so users see attacks on them
        if (failed && ctx.path === '/sign-in/email') {
          const email = typeof ctx.body?.email === 'string' ? ctx.body.email.trim().toLowerCase() : null
          if (!email) return
          const u = await db.query.user.findFirst({ where: eq(schema.user.email, email), columns: { id: true } })
          if (u) {
            log({
              userId: u.id,
              type: 'sign_in_failed',
              detail: signInMethod(ctx.path),
              ...requestInfo(ctx.request),
            })
          }
        }
        if (!failed && ctx.path === '/change-password' && ctx.context.session) {
          log({ userId: ctx.context.session.user.id, type: 'password_changed', ...requestInfo(ctx.request) })
        }
      }),
    },

    plugins: [
      // user.role ("user" | "admin"), bans, admin user management under /api/auth/admin/*
      admin({ defaultRole: 'user', adminRoles: ['admin'] }),
      // rejects passwords found in known data leaks (only 5 characters of the SHA-1 hash leave the Worker)
      haveIBeenPwned({ enabled: config.breachCheck }),
      // Cloudflare Turnstile on the actions bots abuse (only when its keys are set)
      ...(config.turnstile
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: config.turnstile.secretKey,
              endpoints: ['/sign-up/email', '/sign-in/email', '/request-password-reset'],
            }),
          ]
        : []),
    ],
  } satisfies BetterAuthOptions
}

/** IP (from Cloudflare) and user agent of a request, for the security log */
function requestInfo(request: Request | undefined) {
  return {
    ip: request?.headers.get('cf-connecting-ip') ?? null,
    userAgent: request?.headers.get('user-agent') ?? null,
  }
}
