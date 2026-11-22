import { crudErrorMessage } from '../../lib/crud'

/** The readable message of a CRUD error (nothing when there is none), read out by screen readers */
export function CrudError({ error }: { error: unknown }) {
  const message = crudErrorMessage(error)
  return message ? <p role="alert">{message}</p> : null
}
