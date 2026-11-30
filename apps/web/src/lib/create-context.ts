import { createContext, useContext } from 'react'

/**
 * A React context and its hook in one call. The hook throws if a component uses it outside its
 * Provider, so a missing Provider is found at once instead of showing empty values.
 *
 *   export const [FooProvider, useFoo] = createStrictContext<Foo>('Foo')
 */
export function createStrictContext<T>(name: string) {
  const Context = createContext<T | null>(null)
  Context.displayName = name
  function useStrictContext(): T {
    const value = useContext(Context)
    if (value === null) throw new Error(`use${name}() must be used inside <${name}Provider>`)
    return value
  }
  return [Context.Provider, useStrictContext] as const
}
