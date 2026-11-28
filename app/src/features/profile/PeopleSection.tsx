import type { Author, FollowItem } from '@map/shared'
import { useEffect, useState, type FormEvent } from 'react'
import { LuUserMinus, LuUserSearch } from 'react-icons/lu'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import ErrorText from '../../components/ui/fields/ErrorText'
import SearchInput from '../../components/ui/fields/SearchInput'
import TextField from '../../components/ui/fields/TextField'
import ProfilePanel from '../../components/ui/ProfilePanel'
import { ApiError } from '../../lib/api/client'
import { lookupUser } from '../../lib/api/users'
import FollowButton from '../follows/FollowButton'
import { removeFollower, useFollowCounts, useFollowers, useFollowing } from '../follows/followStore'
import Avatar from '../people/Avatar'
import PagerFooter from './PagerFooter'
import { matchPeople, PEOPLE_PAGE } from './people'

type Tab = 'followers' | 'following'

/**
 * The profile's people (docs/plans/42; the lists are docs/plans/40's): the lifted panel without a title tab; Followers · Following as tabs
 * at its top left with their counts, a search of the names already open at its top right, the people as rows (picture, name, Follow /
 * Following), 8 a page with Previous / Next; under them, Find people by email. Only I see my lists (and the people I collaborate with)
 */
export default function PeopleSection({ id }: { id?: string }) {
  const [tab, setTab] = useState<Tab>('followers')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const counts = useFollowCounts()
  const followers = useFollowers()
  const following = useFollowing()
  const list = tab === 'followers' ? followers : following
  const matching = matchPeople(list.items, q)
  const pages = Math.max(1, Math.ceil(matching.length / PEOPLE_PAGE))
  // My followers come a page of 50 at a time: the next one is read when the shown page reaches the end of what is here, or for a search
  const more = tab === 'followers' && followers.cursor !== null
  const hasNext = page < pages - 1 || more
  const shown = matching.slice(page * PEOPLE_PAGE, (page + 1) * PEOPLE_PAGE)

  useEffect(() => {
    if (tab === 'followers' && q.trim() && followers.cursor && followers.status === 'ready') void followers.more()
  }, [tab, q, followers])

  const next = async () => {
    if (page < pages - 1) setPage(page + 1)
    else if (more) {
      await followers.more()
      setPage((p) => p + 1)
    }
  }
  const choose = (t: Tab) => {
    setTab(t)
    setPage(0)
  }

  return (
    <ProfilePanel
      id={id}
      aria-label="People"
      className="scroll-mt-20"
      start={
        <div role="tablist" aria-label="People" className="flex gap-1">
          {(['followers', 'following'] as const).map((t) => (
            <Button key={t} role="tab" size="sm" aria-selected={tab === t} variant={tab === t ? 'primary' : 'underline'} onClick={() => choose(t)}>
              {t === 'followers' ? 'Followers' : 'Following'}
              {counts && <span className="ms-1.5 opacity-70 tabular-nums">{counts[t]}</span>}
            </Button>
          ))}
        </div>
      }
      actions={
        <SearchInput
          label={`Search ${tab === 'followers' ? 'your followers' : 'the people you follow'}`}
          placeholder="Search…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(0)
          }}
          className="w-44 sm:w-56"
        />
      }
      footer={
        <div className="flex flex-col gap-4">
          <PagerFooter label="People" index={page} hasPrevious={page > 0} hasNext={hasNext} loading={list.status === 'loading'} onPrevious={() => setPage(page - 1)} onNext={() => void next()} />
          <div className="border-t border-line pt-4">
            <FindPeople />
          </div>
        </div>
      }
    >
      <ErrorText>{error}</ErrorText>
      <div role="tabpanel" aria-label={tab === 'followers' ? 'Followers' : 'Following'} className="flex min-h-40 flex-col">
        {list.status === 'loading' && list.items.length === 0 && <p className="text-body text-fg-subtle">Loading…</p>}
        {list.status === 'error' && <p className="text-body text-danger">{list.error}</p>}
        {list.status === 'ready' && matching.length === 0 && (
          <p className="text-body text-fg-subtle">
            {q.trim() ? `Nobody matches “${q.trim()}”.` : tab === 'followers' ? 'Nobody follows you yet.' : "You don't follow anyone yet. Find people by their email below."}
          </p>
        )}
        <ul className="flex flex-col divide-y divide-line">
          {shown.map((item) => (
            <PersonRow key={item.id} item={item} tab={tab} onError={setError} />
          ))}
        </ul>
      </div>
    </ProfilePanel>
  )
}

/** One person of a list: picture, name, and what can be done (Follow back / Unfollow; on Followers also Remove) */
function PersonRow({ item, tab, onError }: { item: FollowItem; tab: Tab; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <li className="flex min-h-12 items-center gap-3 py-1.5">
      <Avatar person={item.user} size="size-9" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium">{item.user.name}</span>
        {item.mutual && <span className="text-small text-fg-subtle">{tab === 'followers' ? 'You follow each other' : 'Follows you'}</span>}
      </div>
      <FollowButton person={item.user} followsMe={tab === 'followers'} onError={onError} />
      {tab === 'followers' && (
        <IconButton
          icon={LuUserMinus}
          label={`Remove ${item.user.name} from your followers`}
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            removeFollower(item.id).catch((e: unknown) => {
              onError(e instanceof Error ? e.message : 'Could not remove them')
              setBusy(false)
            })
          }}
        />
      )}
    </li>
  )
}

const lookupError = (e: unknown) =>
  e instanceof ApiError && e.status === 404 ? 'Nobody with this email.' : e instanceof ApiError && e.status === 429 ? 'Too many searches. Wait a minute.' : 'Could not search. Try again.'

/** Find a person by their exact email, then Follow them */
function FindPeople() {
  const [email, setEmail] = useState('')
  const [finding, setFinding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<Author | null>(null)

  const find = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || finding) return
    setFinding(true)
    setError(null)
    setFound(null)
    try {
      setFound(await lookupUser(email))
    } catch (err) {
      setError(lookupError(err))
    } finally {
      setFinding(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <form className="flex items-end gap-2" onSubmit={(e) => void find(e)}>
        <TextField label="Find people by email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="min-w-0 flex-1" />
        <Button variant="underline" type="submit" icon={LuUserSearch} disabled={!email.trim() || finding}>
          {finding ? 'Finding…' : 'Find'}
        </Button>
      </form>
      <ErrorText>{error}</ErrorText>
      {found && (
        <div className="flex items-center gap-3 rounded-(--corner-sm) bg-fill px-3 py-2">
          <Avatar person={found} size="size-9" />
          <span className="min-w-0 flex-1 truncate text-body font-medium">{found.name}</span>
          <FollowButton person={found} onError={setError} />
        </div>
      )}
    </div>
  )
}
