import type { ExplorableName } from '@map/shared'
import ListPage from '../../components/layout/ListPage'
import { ExploreIcon } from '../../components/ui/icons/icons'
import Button from '../../components/ui/buttons/Button'
import SearchInput from '../../components/ui/fields/SearchInput'
import ExploreCard from '../../features/explore/ExploreCard'
import { useExplore } from '../../features/explore/useExplore'

/** Every button of the page: text only, a plain rectangle behind it while hovered (styles/buttons.css: simple hover) */
const SIMPLE_HOVER = 'ui-quiet ui-roomy ui-hover-plain'

const TYPES: { type: ExplorableName | undefined; label: string }[] = [
  { type: undefined, label: 'All' },
  { type: 'articles', label: 'Articles' },
  { type: 'maps', label: 'Maps' },
  { type: 'projects', label: 'Projects' },
  { type: 'folders', label: 'Folders' },
]

/**
 * Explore (docs/plans/41): everyone's public articles, maps, projects and folders, newest first, as the Dashboard's cards with who made
 * them; a search (titles, and the first words of articles and projects) and the kind. The sidebar's Explore row opens it
 */
export default function ExplorePage() {
  const explore = useExplore()
  const loading = explore.status === 'loading'
  return (
    <ListPage title="Explore" icon={ExploreIcon} description="What people made public: open one to read it.">
      <div className="flex flex-col gap-4">
        <div className="w-full max-w-[36rem]">
          <SearchInput
            label="Search public articles, maps, projects and folders"
            placeholder="Search public articles, maps, projects…"
            value={explore.text}
            onChange={(e) => explore.setText(e.target.value)}
            className="w-full"
          />
        </div>
        <div role="radiogroup" aria-label="Kind" className="flex flex-wrap items-center gap-1">
          {TYPES.map((t) => (
            <Button
              key={t.label}
              role="radio"
              aria-checked={explore.type === t.type}
              variant="underline"
              className={`${SIMPLE_HOVER} min-w-0! shrink-0`}
              onClick={() => explore.setType(t.type)}
            >
              {t.label}
            </Button>
          ))}
        </div>
      </div>

      {explore.status === 'error' && (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-body text-danger">
            {explore.error}
          </p>
          <Button variant="underline" className={SIMPLE_HOVER} onClick={explore.retry}>
            Try again
          </Button>
        </div>
      )}
      {loading && explore.items.length === 0 && <p className="text-body text-fg-subtle">Loading…</p>}
      {explore.status === 'ready' && explore.items.length === 0 && (
        <p className="py-10 text-center text-body text-fg-subtle">{explore.q ? `Nothing public matches “${explore.q}”.` : 'Nothing public yet.'}</p>
      )}

      <ul aria-label="Public objects" aria-busy={loading} className={`flex flex-wrap gap-x-4 gap-y-8 max-[33rem]:justify-center transition-opacity ${loading ? 'opacity-60' : ''}`}>
        {explore.items.map((item) => (
          <ExploreCard key={`${item.type}:${item.id}`} item={item} />
        ))}
      </ul>

      {explore.cursor && (
        <Button variant="underline" className={`${SIMPLE_HOVER} self-center`} disabled={explore.more} onClick={() => void explore.loadMore()}>
          {explore.more ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </ListPage>
  )
}
