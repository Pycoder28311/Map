/** Error and success messages, read out by screen readers */
export function Messages({ error, info }: { error?: string | null; info?: string | null }) {
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {info && <p role="status">{info}</p>}
    </>
  )
}
