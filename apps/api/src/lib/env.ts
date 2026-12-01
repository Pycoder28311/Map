import { z } from 'zod'
import type { Bindings } from '../bindings'

/** Empty strings (e.g. a variable saved blank in the dashboard) count as "not set" */
const emptyAsUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)
const optionalText = z.preprocess(emptyAsUndefined, z.string().trim().min(1).optional())
/**
 * An on/off switch: true / false in wrangler.jsonc, or the text "true" / "false" (also "on" / "off")
 * from the dashboard or .dev.vars. Missing → false. Anything else is a configuration error.
 */
const flag = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return false
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase()
    if (t === 'true' || t === 'on') return true
    if (t === 'false' || t === 'off') return false
  }
  return v
}, z.boolean())
const binding = z.custom<object>((v) => typeof v === 'object' && v !== null, { message: 'Binding is missing' })

/** Optional features need ALL of their values; half-configured is an error, not "off" */
const pairs: [string, string][] = [
  ['RESEND_API_KEY', 'EMAIL_FROM'],
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'],
  ['CF_ZONE_ID', 'CF_PURGE_TOKEN'],
]

/** True for http://localhost and http://127.0.0.1 (the same rule as config.isDev) */
function isLocal(url: string) {
  const u = new URL(url)
  return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)
}

const envSchema = z
  .object({
    APP_NAME: z.string().trim().min(1),
    BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, '')),
    BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
    EMAIL_FROM: optionalText,
    RESEND_API_KEY: optionalText,
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    TURNSTILE_SITE_KEY: optionalText,
    TURNSTILE_SECRET_KEY: optionalText,
    CF_ZONE_ID: optionalText,
    /** Uploads served by Cloudflare's CDN straight from R2 (a custom domain on the bucket), e.g. https://files.example.com */
    FILES_PUBLIC_URL: z.preprocess(
      emptyAsUndefined,
      z.url({ protocol: /^https$/ }).transform((url) => url.replace(/\/+$/, '')).optional(),
    ),
    CF_PURGE_TOKEN: optionalText,
    ADMIN_EMAILS: z.string().default(''),
    PASSWORD_BREACH_CHECK: z.preprocess(emptyAsUndefined, z.enum(['on', 'off']).default('on')),
    SECURITY_LOG: flag,
    EMAIL_VERIFICATION: flag,
    EMAIL_CODES: flag,
    BEARER_TOKENS: flag,
    /** Other origins allowed to call the API, comma-separated (scheme://host[:port], e.g. tauri://localhost) */
    WEB_ORIGINS: z
      .string()
      .default('')
      .refine((v) => v.split(',').map((o) => o.trim()).filter(Boolean).every((o) => /^[a-z][a-z0-9+.-]*:\/\/[^\s/,]+\/?$/i.test(o)), 'origins are scheme://host[:port], comma-separated'),
    DB: binding,
    AUTH_STRICT: binding,
    AUTH_EMAIL: binding,
    API_GENERAL: binding,
    ADMIN: binding,
  })
  .superRefine((env, ctx) => {
    for (const [a, b] of pairs) {
      const hasA = env[a as keyof typeof env] !== undefined
      const hasB = env[b as keyof typeof env] !== undefined
      if (hasA !== hasB) ctx.addIssue({ code: 'custom', path: [hasA ? b : a], message: `${a} and ${b} must be set together` })
    }
    // Confirmation links are emails: the switch needs email set up
    if (env.EMAIL_VERIFICATION && (env.RESEND_API_KEY === undefined || env.EMAIL_FROM === undefined)) {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_VERIFICATION'], message: 'needs RESEND_API_KEY and EMAIL_FROM' })
    }
    // sign-in codes are emails too
    if (env.EMAIL_CODES && (env.RESEND_API_KEY === undefined || env.EMAIL_FROM === undefined)) {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_CODES'], message: 'needs RESEND_API_KEY and EMAIL_FROM' })
    }
    // A public site must have the Turnstile bot check: without it, many-IP attacks on sign-in and
    // sign-up only meet per-IP limits. Local development (http://localhost) may run without it.
    if (!isLocal(env.BETTER_AUTH_URL) && (env.TURNSTILE_SITE_KEY === undefined || env.TURNSTILE_SECRET_KEY === undefined)) {
      for (const name of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'] as const) {
        if (env[name] === undefined) ctx.addIssue({ code: 'custom', path: [name], message: 'required on a public site' })
      }
    }
  })

export type ValidEnv = z.infer<typeof envSchema>

/** Thrown when variables are missing or invalid. Lists names only, never values. */
export class EnvError extends Error {
  constructor(public names: string[]) {
    super(`Missing or invalid environment variables: ${names.join(', ')}`)
  }
}

const cache = new WeakMap<object, ValidEnv>()

/** Validates the environment once per Worker instance and returns the parsed values */
export function getEnv(env: Bindings): ValidEnv {
  const cached = cache.get(env)
  if (cached) return cached
  const result = envSchema.safeParse(env)
  if (!result.success) {
    throw new EnvError([...new Set(result.error.issues.map((issue) => String(issue.path[0])))])
  }
  cache.set(env, result.data)
  return result.data
}
