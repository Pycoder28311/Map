import type { Session, SessionUser } from './auth'
import type { Bindings } from './env'

/** Hono generics for every route: c.env is typed, c.get('user') / c.get('session') come from middleware/session.ts */
export type AppEnv = {
  Bindings: Bindings
  Variables: {
    user: SessionUser | null
    session: Session | null
  }
}
