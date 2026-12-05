/** Error and success messages, read out by screen readers (BackendFormat's; Map's look: ErrorText's red, a muted line for info) */
export function Messages({ error, info }: { error?: string | null; info?: string | null }) {
  return (
    <>
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="text-body text-fg-muted">
          {info}
        </p>
      )}
    </>
  )
}
