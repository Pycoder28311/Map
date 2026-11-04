import type { AppConfig } from './config'

export type Email = { to: string; subject: string; text: string; html: string }

/**
 * Sends an email through Resend's HTTP API (no SDK needed on Workers).
 * Errors log the status code only: Resend's response can contain email addresses (personal data).
 */
export async function sendEmail(config: AppConfig, email: Email) {
  if (!config.email) throw new Error('Email is not configured')
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.email.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.email.from, ...email }),
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw new Error(`Email provider failed with status ${res.status}`)
  }
}
