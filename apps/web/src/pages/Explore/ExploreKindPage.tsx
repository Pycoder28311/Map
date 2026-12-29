import type { ExplorableName } from '@map/shared'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import ListPage from '../../components/layout/ListPage'
import Button from '../../components/ui/buttons/Button'
import NavButton from '../../components/ui/buttons/NavButton'
import { ExploreIcon } from '../../components/ui/icons/icons'
import ExploreCard from '../../features/explore/ExploreCard'
import { ExploreSearch, ListState } from '../../features/explore/exploreParts'
import { KINDS, SIMPLE_HOVER, withSearch } from '../../features/explore/kinds'
import { useExploreList, useExploreSearch } from '../../features/explore/useExplore'
import { texts } from '../../lib/texts'

const PAGE = 24

/** Every public object of one kind, a page at a time */
function All({ type, q }: { type: ExplorableName; q: string }) {
  const list = useExploreList(type, q, PAGE)
  return (
    <>
      <ListState list={list} q={q} />
      <ul aria-label="Public objects" aria-busy={list.status === 'loading'} className="flex flex-wrap gap-x-4 gap-y-8 max-[33rem]:justify-center">
        {list.items.map((item) => (
          <ExploreCard key={item.id} item={item} />
        ))}
      </ul>
      {list.cursor && (
        <Button variant="underline" className={`${SIMPLE_HOVER} self-center`} disabled={list.more} onClick={() => void list.loadMore()}>
          {list.more ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </>
  )
}

/** /explore/<type>: a row's See all, with the kinds as tabs on top */
export default function ExploreKindPage() {
  const { type } = useParams()
  const navigate = useNavigate()
  const { q, text, setText } = useExploreSearch()
  const kind = KINDS.find((k) => k.type === type)
  if (!kind) return <Navigate to="/explore" replace />

  return (
    <ListPage title={kind.label} icon={ExploreIcon} description="What people made public: open one to read it." onBack={() => navigate(withSearch('/explore', q))} backLabel={texts.common.back}>
      <div className="flex flex-col gap-4">
        <nav aria-label="Kind" className="flex flex-wrap items-center gap-1">
          {KINDS.map((k) => (
            <NavButton key={k.type} variant="underline" className={SIMPLE_HOVER} to={withSearch(`/explore/${k.type}`, q)}>
              {k.label}
            </NavButton>
          ))}
        </nav>
        <ExploreSearch text={text} setText={setText} />
      </div>
      <All key={kind.type} type={kind.type} q={q} />
    </ListPage>
  )
}
