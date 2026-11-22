// App-wide React context (useContext). Set up for later: no page uses it yet.
//
// What belongs here: small UI state many components share (e.g. a theme, an open sidebar, a
// toast message). What does NOT: data from the API (TanStack Query caches that, per user), the
// signed-in user (useSession), and anything secret (React state is readable by any page script).
import { createStrictContext } from '../lib/create-context'

export type AppContextValue = {
  /** A fixed example value */
  appName: string
  /** An example of shared state: any component can read and change it */
  example: string
  setExample: (value: string) => void
}

export const [AppContextProvider, useAppContext] = createStrictContext<AppContextValue>('AppContext')
