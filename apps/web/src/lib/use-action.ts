import { useState } from 'react'
import { errorMessage } from './auth-client'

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
      setError('Network error. Please try again.')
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
  if (c === 'account_not_linked')
    return 'An account with this email already exists. Sign in with your password first; Google can only be linked to a confirmed email.'
  if (c === 'invalid_token' || c === 'token_expired') return 'This link is invalid or has expired.'
  if (c === 'access_denied') return 'Google sign-in was cancelled.'
  if (c === 'banned' || c.includes('banned')) return 'This account has been suspended.'
  return 'Something went wrong. Please try again.'
}
