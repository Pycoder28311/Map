/** One pass of the light through the digits of a code (ms): styles/codeField.css, --code-flow */
const CODE_FLOW_MS = 1000

/** Waits for one pass, so it is seen whole even when the answer comes at once; not at all for people who ask for less motion */
export function codeFlowPass(): Promise<void> {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return still ? Promise.resolve() : new Promise((done) => setTimeout(done, CODE_FLOW_MS))
}
