import type { PublicConfig } from '@backendformat/shared'
import type { Bindings } from '../bindings'
import { getConfig, type AppConfig } from './config'

/**
 * THE one place that decides what the website may know about the server's settings. It reads only
 * public facts (on/off, the app name, the Turnstile SITE key); publicConfigTag() (packages/shared)
 * also drops any field not in the shared schema. Never add a secret here. Pure: no Worker APIs, so
 * the Vite dev server can run it too.
 */
export function publicConfig(
  config: Pick<AppConfig, 'appName' | 'email' | 'google' | 'turnstile' | 'securityLog' | 'emailVerification' | 'uploads' | 'filesUrl' | 'emailCodes'>,
): PublicConfig {
  return {
    appName: config.appName,
    email: config.email !== null,
    google: config.google !== null,
    turnstileSiteKey: config.turnstile?.siteKey ?? null,
    securityLog: config.securityLog,
    emailVerification: config.emailVerification,
    uploads: config.uploads,
    filesUrl: config.filesUrl,
    emailCodes: config.emailCodes && config.email !== null,
  }
}

/**
 * For the Vite dev server (apps/web/vite.config.ts): the same config, from the variables in
 * apps/api/.dev.vars + wrangler.jsonc, through the same checks as the Worker. Bindings aren't read
 * for it, so stand-ins are passed.
 */
export function publicConfigFromVars(vars: Record<string, string | undefined>, bound: { files?: boolean } = {}): PublicConfig {
  const standIn = {}
  const env = {
    ...vars,
    DB: standIn,
    AUTH_STRICT: standIn,
    AUTH_EMAIL: standIn,
    API_GENERAL: standIn,
    ADMIN: standIn,
    // Map's own bindings
    BUCKET: standIn,
    BOARDS: standIn,
    USER_LOOKUP: standIn,
    COMMENTS: standIn,
    SOCIAL_WRITES: standIn,
    ...(bound.files && { FILES: standIn }),
  }
  return publicConfig(getConfig(env as unknown as Bindings))
}
