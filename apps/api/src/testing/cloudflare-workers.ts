// Stand-in for the Workers runtime's `cloudflare:workers` module in Map's Node tests (vitest.node.config.ts only; the
// Worker itself gets the real one). waitUntil runs the work and logs a failure, like the runtime after a response.
export function waitUntil(promise: Promise<unknown>): void {
  promise.catch((err: unknown) => console.error(err))
}
