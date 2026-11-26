import { useState } from 'react'
import { errorMessage } from './auth-client'
import { texts } from './texts'

type ApiError = { code?: string; message?: string; status?: number } | null
export type Result = { error: ApiError }

/** Form state for one action: busy flag, one error and one success message */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  /** Runs a Better Auth call; returns the error (or null on success) */
  async function run(fn: () => Promise<Result>, success?: string): Promise<ApiError> {
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      const { error } = await fn()
      if (error) setError(errorMessage(error))
      else if (success) setInfo(success)
      return error
    } catch {
      setError(texts.errors.network)
      return { message: 'network' }
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, info, setError, setInfo, run }
}

/** Errors Better Auth puts in the address after a redirect (Google, email links) */
export function urlErrorMessage(code: string | null) {
  if (!code) return null
  const c = code.toLowerCase()
  const inAddress = texts.errors.inAddress
  return inAddress[c] ?? (c.includes('banned') ? inAddress.banned! : texts.errors.generic)
}
