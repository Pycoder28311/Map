import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useAppContext } from '../src/context/app-context'
import { AppProvider } from '../src/context/AppProvider'

describe('app context (useContext)', () => {
  it('gives its value inside <AppProvider>, and shared state can change', () => {
    const { result } = renderHook(() => useAppContext(), { wrapper: AppProvider })
    expect(result.current.appName).toBe('BackendFormat')
    expect(result.current.example).toBe('')
    act(() => result.current.setExample('hello'))
    expect(result.current.example).toBe('hello')
  })
  it('the same object until something changes (no needless re-renders)', () => {
    const { result, rerender } = renderHook(() => useAppContext(), { wrapper: AppProvider })
    const first = result.current
    rerender()
    expect(result.current).toBe(first)
  })
  it('a component outside the provider gets a clear error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useAppContext())).toThrow('useAppContext() must be used inside <AppContextProvider>')
  })
})
