import { Navigate, useSearchParams } from 'react-router-dom'
import ListPage from '../../components/layout/ListPage'
import ButtonLink from '../../components/ui/buttons/ButtonLink'
import { ExploreIcon } from '../../components/ui/icons/icons'
import ExploreCard from '../../features/explore/ExploreCard'
import { ExploreSearch, ListState } from '../../features/explore/exploreParts'
import { KINDS, SIMPLE_HOVER, withSearch } from '../../features/explore/kinds'
import { useExploreList, useExploreSearch } from '../../features/explore/useExplore'

/** Cards in a kind's row; the rest are behind See all */
const ROW = 12

/** One kind's newest, side by side, scrolled sideways */
function Row({ type, label, q }: (typeof KINDS)[number] & { q: string }) {
  const list = useExploreList(type, q, ROW)
  return (
    <section aria-labelledby={`explore-${type}`} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <h2 id={`explore-${type}`} className="text-title font-semibold">
          {label}
        </h2>
        <ButtonLink variant="underline" className={SIMPLE_HOVER} to={withSearch(`/explore/${type}`, q)}>
          See all<span className="sr-only"> {label.toLowerCase()}</span>
        </ButtonLink>
      </div>
      <ListState list={list} q={q} />
      {list.items.length > 0 && (
        <ul aria-label={`Public ${label.toLowerCase()}`} aria-busy={list.status === 'loading'} className="-mx-2 flex snap-x scroll-px-2 gap-4 overflow-x-auto px-2 py-2">
          {list.items.map((item) => (
            <ExploreCard key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  )
}

// No <main> here: AppLayout provides it
/**
 * Explore (docs/plans/41): everyone's public articles, maps and projects, a row of each, newest first, as the Dashboard's cards with who
 * made them; a search (titles, and the first words of articles and projects). The sidebar's Explore row opens it
 */
export default function ExplorePage() {
  const { q, text, setText } = useExploreSearch()
  const [params] = useSearchParams()
  // An address from before each kind had its own page: /explore?type=maps
  const old = KINDS.find((k) => k.type === params.get('type'))
  if (old) return <Navigate to={withSearch(`/explore/${old.type}`, q)} replace />

  return (
    <ListPage title="Explore" icon={ExploreIcon} description="What people made public: open one to read it.">
      <ExploreSearch text={text} setText={setText} />
      {KINDS.map((k) => (
        <Row key={k.type} {...k} q={q} />
      ))}
    </ListPage>
  )
}
