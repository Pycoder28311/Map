// Account rules used by BOTH the API (apps/api/src/auth/options.ts) and the React forms
import { z } from 'zod'
import { site } from './site'
import { messages } from './messages'

export const PASSWORD_MIN = site.account.passwordMin
export const PASSWORD_MAX = site.account.passwordMax
export const NAME_MAX = site.account.nameMax

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email(messages.enterEmail))
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, messages.minChars(PASSWORD_MIN))
  .max(PASSWORD_MAX, messages.maxChars(PASSWORD_MAX))
export const nameSchema = z.string().trim().min(1, messages.enterName).max(NAME_MAX, messages.maxChars(NAME_MAX))

export const signUpSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema })
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, messages.enterPassword) })
