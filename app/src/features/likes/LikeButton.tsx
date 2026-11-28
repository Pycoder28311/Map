import type { LikableName, LikeState } from '@map/shared'
import { useEffect, useState } from 'react'
import { LuHeart } from 'react-icons/lu'
import Button from '../../components/ui/buttons/Button'
import { likeObject, likeState, unlikeObject } from '../../lib/api/likes'

type Props = { objectType: LikableName; objectId: number; size?: 'xs' | 'sm' | 'md' }

/**
 * Like (docs/plans/42): ♡ and how many like it; liked, a filled ♥ on the green Primary (as Save). The state is read once; a click changes it
 * at once (optimistic) and goes back if the server says no
 */
export default function LikeButton({ objectType, objectId, size = 'sm' }: Props) {
  const [state, setState] = useState<LikeState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const abort = new AbortController()
    likeState(objectType, objectId, abort.signal).then(setState, () => {
      // No state: the button stays hidden (the object is not readable, or the server is away)
    })
    return () => abort.abort()
  }, [objectType, objectId])

  if (!state) return null
  const toggle = async () => {
    const before = state
    const next = { liked: !before.liked, count: Math.max(0, before.count + (before.liked ? -1 : 1)) }
    setState(next)
    setBusy(true)
    setError(null)
    try {
      await (before.liked ? unlikeObject(objectType, objectId) : likeObject(objectType, objectId))
    } catch (e) {
      setState(before)
      setError(e instanceof Error ? e.message : 'Could not change it')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button
      variant={state.liked ? 'primary' : 'underline'}
      size={size}
      icon={LuHeart}
      aria-pressed={state.liked}
      aria-label={`${state.liked ? 'Liked' : 'Like'}, ${state.count} ${state.count === 1 ? 'like' : 'likes'}`}
      title={error ?? undefined}
      disabled={busy}
      className={state.liked ? '[&_svg]:fill-current' : ''}
      onClick={() => void toggle()}
    >
      {state.liked ? 'Liked' : 'Like'}
      {state.count > 0 && <span className="ms-1.5 tabular-nums opacity-70">{state.count}</span>}
    </Button>
  )
}
