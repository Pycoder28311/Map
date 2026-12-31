import { useEffect } from 'react'
import { loadingStore } from './loadingStore'

/** While `active`, the app is loading: the hourglass shows in the middle of the screen if it takes long enough to notice */
export function useLoading(active: boolean) {
  useEffect(() => (active ? loadingStore.begin() : undefined), [active])
}

/** Render it in place of what is still loading (it draws nothing there itself): the hourglass shows while it is mounted */
export default function Loading() {
  useLoading(true)
  return null
}
