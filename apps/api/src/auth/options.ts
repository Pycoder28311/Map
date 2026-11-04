// The ONE Better Auth configuration. Used by the Worker (auth/index.ts) and by the CLI that generates
// the auth tables (better-auth.config.ts), so the database and the code can never drift apart.
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from '@backendformat/shared'
import type { BetterAuthOptions } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api'
import { admin, captcha, emailOTP, haveIBeenPwned } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import type { Db } from '../db'
import * as schema from '../db/schema'
import { changeEmailConfirmation, deleteAccountEmail, resetPasswordEmail, signInCodeEmail, verifyEmail } from '../emails'
import type { AppConfig } from '../lib/config'
import { sendEmail, type Email } from '../lib/email'
import { logAuthEvent, signInMethod } from './events'


/**
 * How long a signed copy of the session is trusted without reading D1. Higher = fewer reads; but a
 * revoked session, ban or role change can take this long to apply. 5 minutes is a common balance.
 */
const SESSION_COOKIE_CACHE_SECONDS = 5 * 60

/**
 * The email-code plugin is used ONLY for "email me a sign-in code". Its other features (reset the
 * password or confirm the email with a code) are never offered: their codes would be created but
 * never sent, leaving 6-digit codes an attacker could guess. They are always switched off.
 */
const UNUSED_EMAIL_CODE_PATHS = [
  '/email-otp/request-password-reset',
  '/forget-password/email-otp',
  '/email-otp/reset-password',
  '/email-otp/verify-email',
  '/email-otp/check-verification-otp',
]

/** Better Auth routes that only make sense when emails can be sent */
const EMAIL_PATHS = [
  '/send-verification-email',
  '/request-password-reset',
  '/change-email',
  '/email-otp/send-verification-otp',
  '/sign-in/email-otp',
]

export type AuthDeps = {
  config: AppConfig
  db: Db
  /** Runs work after the response is sent (Cloudflare's waitUntil) */
  background: (promise: Promise<unknown>) => void
}

/** A user's name as stored: trimmed, 1–60 characters */
function checkedName(name: string) {
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > NAME_MAX) {
    throw new APIError('BAD_REQUEST', { message: `The name must have 1 to ${NAME_MAX} characters` })
  }
  return trimmed
}

export function authOptions({ config, db, background }: AuthDeps) {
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
    disabledPaths: [...UNUSED_EMAIL_CODE_PATHS, ...(emailOn ? [] : EMAIL_PATHS)],

    emailAndPassword: {
      enabled: true,
      // Until email is configured, nobody could ever confirm their address, so it can't be required yet
      requireEmailVerification: emailOn,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true, // a reset signs out every device
      ...(emailOn && {
        sendResetPassword: async ({ user, url }) => send({ to: user.email, ...resetPasswordEmail(config, url) }),
      }),
      onPasswordReset: async ({ user }, request) =>
        log({ userId: user.id, type: 'password_reset', ...requestInfo(request) }),
    },

    ...(emailOn && {
      emailVerification: {
        sendOnSignUp: true,
        sendOnSignIn: true, // an unverified sign-in attempt sends a fresh link
        autoSignInAfterVerification: true,
        expiresIn: 24 * 60 * 60,
        sendVerificationEmail: async ({ user, url }) => send({ to: user.email, ...verifyEmail(config, url) }),
      },
    }),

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
      changeEmail: {
        enabled: emailOn,
        // The CURRENT address must approve the change, so a stolen session can't take the account
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) =>
          send({ to: user.email, ...changeEmailConfirmation(config, newEmail, url) }),
      },
      deleteUser: {
        enabled: true,
        // With email: a confirmation link. Without: Better Auth requires the password or a fresh session
        ...(emailOn && {
          sendDeleteAccountVerification: async ({ user, url }) =>
            send({ to: user.email, ...deleteAccountEmail(config, url) }),
        }),
      },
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
              ...(user.emailVerified && isAdminEmail(user.email) ? { role: 'admin' } : {}),
            },
          }),
          after: async (user, ctx) =>
            log({ userId: user.id, type: 'sign_up', detail: signInMethod(ctx?.path), ...requestInfo(ctx?.request) }),
        },
        update: {
          before: async (data) =>
            typeof data.name === 'string' ? { data: { ...data, name: checkedName(data.name) } } : { data },
          after: async (user, ctx) => {
            if (ctx?.path === '/verify-email' && user.emailVerified) {
              log({ userId: user.id, type: 'email_verified', ...requestInfo(ctx.request) })
            }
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
      // Codes can only be requested for signing in. Without this, "email-verification" or
      // "forget-password" codes could be created (and never sent) for anyone's email
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/email-otp/send-verification-otp' && ctx.body?.type !== 'sign-in') {
          throw new APIError('BAD_REQUEST', { message: 'Only sign-in codes can be requested', code: 'INVALID_OTP_TYPE' })
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const failed = isAPIError(ctx.context.returned)
        // Failed sign-ins go to the account's log (1 read to find it), so users see attacks on them
        if (failed && (ctx.path === '/sign-in/email' || ctx.path === '/sign-in/email-otp')) {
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
      // "email me a sign-in code": existing accounts only (sign-up stays with password or Google)
      emailOTP({
        otpLength: 6,
        expiresIn: 10 * 60,
        allowedAttempts: 3,
        disableSignUp: true,
        storeOTP: 'hashed',
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type !== 'sign-in') return
          send({ to: email, ...signInCodeEmail(config, otp) })
        },
      }),
      // Cloudflare Turnstile on the actions bots abuse (only when its keys are set)
      ...(config.turnstile
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: config.turnstile.secretKey,
              endpoints: ['/sign-up/email', '/sign-in/email', '/request-password-reset', '/email-otp/send-verification-otp'],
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
