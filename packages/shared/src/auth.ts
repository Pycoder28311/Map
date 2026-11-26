// Account rules used by BOTH the API (apps/api/src/auth/options.ts) and the React forms
import { z } from 'zod'
import { site } from './site'

export const PASSWORD_MIN = site.account.passwordMin
export const PASSWORD_MAX = site.account.passwordMax
export const NAME_MAX = site.account.nameMax

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email'))
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `At least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `At most ${PASSWORD_MAX} characters`)
export const nameSchema = z.string().trim().min(1, 'Enter your name').max(NAME_MAX, `At most ${NAME_MAX} characters`)

export const signUpSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema })
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password') })
