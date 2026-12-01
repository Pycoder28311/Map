import { PUBLIC_CONFIG_ELEMENT_ID, publicConfigSchema, type PublicConfig } from '@backendformat/shared'

/** All optional features off: used only when the page has no (valid) config tag */
const ALL_OFF: PublicConfig = { appName: 'App', email: false, google: false, turnstileSiteKey: null, securityLog: false, emailVerification: false, uploads: false, filesUrl: null, emailCodes: false }

/**
 * Reads the config the Worker wrote into the page (apps/api/src/lib/public-config.ts; in development
 * the Vite plugin in vite.config.ts). It's data in a <script type="application/json"> tag, read once.
 * Display only: the server enforces every setting itself.
 */
export function readAppConfig(doc: Document = document): PublicConfig {
  const text = doc.getElementById(PUBLIC_CONFIG_ELEMENT_ID)?.textContent
  if (text) {
    try {
      const parsed = publicConfigSchema.safeParse(JSON.parse(text))
      if (parsed.success) return parsed.data
    } catch {
      // not JSON: same as missing
    }
  }
  if (import.meta.env.MODE !== 'test') console.error(`The page has no valid #${PUBLIC_CONFIG_ELEMENT_ID} tag: optional features are shown as off`)
  return ALL_OFF
}

/** Which sign-in options this deploy has (email, Google, Turnstile) and the app's name */
export const appConfig: PublicConfig = readAppConfig()
