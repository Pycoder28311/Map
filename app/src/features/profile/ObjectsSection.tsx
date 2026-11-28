import type { MyComment, ProfileObject } from '@map/shared'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LuSearch, LuX } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/buttons/Button'
import ButtonLink from '../../components/ui/buttons/ButtonLink'
import IconButton from '../../components/ui/buttons/IconButton'
import SearchInput from '../../components/ui/fields/SearchInput'
import ProfilePanel from '../../components/ui/ProfilePanel'
import { DAY_MONTH_YEAR } from '../../lib/dates'
import { useMediaQuery } from '../../lib/useMediaQuery'
import ExploreCard from '../explore/ExploreCard'
import { useWorkspace } from '../workspace/useWorkspace'
import PagerFooter from './PagerFooter'
import { startTabs, swapTab, TAB_LABEL, type ObjectTab } from './tabSwap'
import { useProfileList, type ProfileRow } from './useProfileList'

const SWAP_MS = 250
const DEBOUNCE_MS = 300

const EMPTY: Record<ObjectTab, string> = {
  saved: 'Nothing saved yet. Find something on Explore.',
  liked: 'Nothing liked yet. Find something on Explore.',
  comments: 'You have not commented yet.',
  public: 'Nothing of yours is public yet.',
  shared: 'Nothing is shared with you yet.',
}

/** Moves `el` from where `from` was to where it is now (its middle on the other's middle), with the `translate` property: an element's
 * own `transform` (the title tab's) stays */
function slideFrom(el: HTMLElement | null, from: DOMRect) {
  if (!el) return
  const to = el.getBoundingClientRect()
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: SWAP_MS, easing: 'ease-out' })
}

/**
 * The profile's objects (docs/plans/42): Saved, Liked, Comments, Public and Shared. The chosen tab is the panel's title; the four others are
 * buttons under it (2 × 2), and a click slides that button into the title's place and the old title into the button's. The objects are the
 * Dashboard's cards, 3 a page (2 on phones), with Previous / Next; comments are rows. 🔍 opens a search of the tab; Explore on Saved and Liked
 */
export default function ObjectsSection({ id }: { id?: string }) {
  const [tabs, setTabs] = useState(startTabs)
  const tab = tabs.current
  const phone = useMediaQuery('(max-width: 639px)')
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [searching, setSearching] = useState(false)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const list = useProfileList(tab, q || undefined, phone ? 2 : 3)

  // The search follows the field 300 ms after the last key
  useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const titleRef = useRef<HTMLSpanElement>(null)
  const slotRefs = useRef<(HTMLButtonElement | null)[]>([])
  const swap = useRef<{ slot: number; title: DOMRect; button: DOMRect } | null>(null)
  const choose = (slot: number) => {
    const title = titleRef.current?.getBoundingClientRect()
    const button = slotRefs.current[slot]?.getBoundingClientRect()
    swap.current = title && button && !reduced ? { slot, title, button } : null
    setTabs((t) => swapTab(t, slot))
  }
  // After the swap: the title (now the clicked tab) comes from the button's place, the button (now the old title) from the title's
  useLayoutEffect(() => {
    const s = swap.current
    swap.current = null
    if (!s) return
    slideFrom(titleRef.current, s.button)
    slideFrom(slotRefs.current[s.slot], s.title)
  }, [tabs])

  const closeSearch = () => {
    setSearching(false)
    setText('')
    setQ('')
  }

  const actions = (
    <>
      {(tab === 'saved' || tab === 'liked') && (
        <ButtonLink variant="underline" size="sm" to="/explore">
          Explore
        </ButtonLink>
      )}
      {searching ? (
        <div className="flex items-center gap-1">
          <SearchInput
            autoFocus
            label={`Search ${TAB_LABEL[tab]}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                closeSearch()
              }
            }}
            className="w-44 animate-[ui-grow-left_180ms_ease-out] sm:w-56 motion-reduce:animate-none"
          />
          <IconButton icon={LuX} label="Close the search" size="sm" onClick={closeSearch} />
        </div>
      ) : (
        <IconButton icon={LuSearch} label={`Search ${TAB_LABEL[tab]}`} size="sm" onClick={() => setSearching(true)} />
      )}
    </>
  )

  const loading = list.status === 'loading'
  return (
    <div id={id} className="flex scroll-mt-20 flex-col gap-4">
      <ProfilePanel
        aria-label={`Objects: ${TAB_LABEL[tab]}`}
        title={TAB_LABEL[tab]}
        titleRef={titleRef}
        actions={actions}
        footer={<PagerFooter label={TAB_LABEL[tab]} index={list.index} hasPrevious={list.hasPrevious} hasNext={list.hasNext} loading={loading} onPrevious={list.previous} onNext={list.next} />}
      >
        {list.status === 'error' && (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="text-body text-danger">
              {list.error}
            </p>
            <Button variant="underline" size="sm" onClick={list.retry}>
              Try again
            </Button>
          </div>
        )}
        {list.status === 'ready' && list.items.length === 0 && (
          <p className="py-10 text-center text-body text-fg-subtle">{q ? `Nothing matches “${q}”.` : EMPTY[tab]}</p>
        )}
        {loading && list.items.length === 0 && <p className="py-10 text-center text-body text-fg-subtle">Loading…</p>}
        <Rows rows={list.items} busy={loading} />
      </ProfilePanel>

      {/* The four other tabs: a click makes one the title */}
      <div role="group" aria-label="Show" className="grid grid-cols-2 gap-3 sm:max-w-[28rem]">
        {tabs.slots.map((t, slot) => (
          <Button
            key={slot}
            ref={(el: HTMLButtonElement | null) => {
              slotRefs.current[slot] = el
            }}
            tone="gray"
            className="w-full"
            onClick={() => choose(slot)}
          >
            {TAB_LABEL[t]}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** A page of the tab: the objects as cards in a row, or the comments as rows */
function Rows({ rows, busy }: { rows: ProfileRow[]; busy: boolean }) {
  if (rows.length === 0) return null
  if (rows[0].kind === 'comment') {
    return (
      <ul aria-busy={busy} className={`flex flex-col divide-y divide-line transition-opacity ${busy ? 'opacity-60' : ''}`}>
        {rows.map((r) => r.kind === 'comment' && <CommentRow key={r.comment.id} comment={r.comment} />)}
      </ul>
    )
  }
  return (
    <ul aria-busy={busy} className={`grid grid-cols-2 justify-items-center gap-x-2 gap-y-4 transition-opacity sm:grid-cols-3 ${busy ? 'opacity-60' : ''}`}>
      {rows.map((r) => r.kind === 'object' && <Card key={`${r.object.type}:${r.object.id}`} object={r.object} />)}
    </ul>
  )
}

/** A card, smaller where three do not fit (the Dashboard's cards are 15rem) */
function Card({ object }: { object: ProfileObject }) {
  return (
    <div className="[zoom:0.6] sm:[zoom:0.72] lg:[zoom:0.9]">
      <ExploreCard item={object} showOwner={!object.mine} />
    </div>
  )
}

/** A comment I wrote: its first words, the article it is on and its date; a click opens the article */
function CommentRow({ comment }: { comment: MyComment }) {
  const workspace = useWorkspace()
  return (
    <li>
      <Link
        to={workspace.hrefOf({ type: 'article', id: String(comment.articleId) })}
        className="flex flex-col gap-0.5 py-2.5 hover:bg-fill/40 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="truncate text-body">{comment.excerpt}</span>
        <span className="flex min-w-0 gap-2 text-small text-fg-muted">
          <span className="truncate">on {comment.articleTitle || 'Untitled article'}</span>
          <span className="shrink-0 text-fg-subtle">· {DAY_MONTH_YEAR.format(new Date(comment.createdAt))}</span>
        </span>
      </Link>
    </li>
  )
}
