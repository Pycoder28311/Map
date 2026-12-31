import Button from '../../components/ui/buttons/Button'
import SearchInput from '../../components/ui/fields/SearchInput'
import { SIMPLE_HOVER } from './kinds'
import Loading from '../../components/ui/loading/Loading'

/** The search of the Explore pages */
export function ExploreSearch({ text, setText }: { text: string; setText: (text: string) => void }) {
  return (
    <div className="w-full max-w-[36rem]">
      <SearchInput
        label="Search public articles, maps and projects"
        placeholder="Search public articles, maps, projects…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full"
      />
    </div>
  )
}

/** A list that couldn't be read, or one with nothing in it */
export function ListState({ list, q }: { list: { status: 'loading' | 'ready' | 'error'; error: string | null; items: unknown[]; retry: () => void }; q: string }) {
  if (list.status === 'error')
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-body text-danger">
          {list.error}
        </p>
        <Button variant="underline" className={SIMPLE_HOVER} onClick={list.retry}>
          Try again
        </Button>
      </div>
    )
  if (list.items.length > 0) return null
  // (a search as one types: a small text, the loading page would cover the field)
  if (list.status === 'loading') return q ? <p className="py-4 text-body text-fg-subtle">Loading…</p> : <Loading />
  return <p className="py-4 text-body text-fg-subtle">{q ? `Nothing public matches “${q}”.` : 'Nothing public yet.'}</p>
}
