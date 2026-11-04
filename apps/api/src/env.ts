// The Worker's bindings and variables (configured in wrangler.jsonc and .dev.vars / secrets)
export type Bindings = {
  DB: D1Database
  BUCKET: R2Bucket
  ASSETS: Fetcher
  BETTER_AUTH_SECRET: string
  BETTER_AUTH_URL: string
}
