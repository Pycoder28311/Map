import { z } from 'zod'

/**
 * The settings the website needs before anyone signs in: which sign-in options are on. The Worker
 * writes them INTO the page (apps/api/src/lib/public-config.ts), so no request is needed to get
 * them. Public by design: never a secret here (the Turnstile SITE key is meant to be public).
 */
export const publicConfigSchema = z.object({
  appName: z.string().min(1),
  /** Email is configured: the password reset works */
  email: z.boolean(),
  /** Google sign-in is configured */
  google: z.boolean(),
  /** Cloudflare Turnstile site key, or null when the bot check is off */
  turnstileSiteKey: z.string().min(1).nullable(),
  /** The account's security log is on (SECURITY_LOG): the account page shows it */
  securityLog: z.boolean(),
  /** Sign-up confirms the email with a link before the first sign-in (EMAIL_VERIFICATION) */
  emailVerification: z.boolean(),
  /** Uploads are on (the FILES bucket is bound): the website may show file pickers */
  uploads: z.boolean(),
  /** Where uploaded files are served (fileUrl(filesUrl, key)), or null while uploads are off */
  filesUrl: z.string().min(1).nullable(),
  /** Sign-in with a 6-digit code by email is on (EMAIL_CODES) */
  emailCodes: z.boolean(),
})

export type PublicConfig = z.infer<typeof publicConfigSchema>

/** id of the <script type="application/json"> tag that holds it */
export const PUBLIC_CONFIG_ELEMENT_ID = 'app-config'

/**
 * The tag added to the page. JSON inside <script type="application/json"> is data, never run. `<`,
 * `>` and `&` are written as < / > / & (still the same JSON), so no value can end
 * the tag or start an HTML comment.
 */
export function publicConfigTag(config: PublicConfig): string {
  const json = JSON.stringify(publicConfigSchema.parse(config))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
  return `<script id="${PUBLIC_CONFIG_ELEMENT_ID}" type="application/json">${json}</script>`
}
