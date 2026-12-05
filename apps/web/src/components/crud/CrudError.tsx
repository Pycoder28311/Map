import { crudErrorMessage } from '../../lib/crud/errors'

/** The readable message of a CRUD error (nothing when there is none), read out by screen readers (Map's look: ErrorText's red) */
export function CrudError({ error }: { error: unknown }) {
  const message = crudErrorMessage(error)
  return message ? (
    <p role="alert" className="text-body text-danger">
      {message}
    </p>
  ) : null
}
