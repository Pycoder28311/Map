import { useDroppable } from '@dnd-kit/core'
import { PAGE_SIZE_DEFAULT } from '@map/shared/page-size'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import { AddIcon, BackIcon, DeleteIcon, ExpandIcon, ForwardIcon } from '../../components/ui/icons/icons'
import ResourceCreateDialog from '../../components/ui/resource/ResourceCreateDialog'
import ResourceModal from '../../components/ui/resource/ResourceModal'
import { authClient } from '../../lib/auth-client'
import { useResourceMenu } from '../../lib/resource/actions'
import { actionsOf, useResourceLists } from '../../lib/resource/hooks'
import { parentFields } from '../../lib/resource/parent'
import { compareEntries, positionAtStart } from '../../lib/resource/reorder'
import { RESOURCES, resourceByName } from '../../resources/registry'
import type { AnyResource } from '../../resources/types'
import { useObjectDrop } from '../drag/objectDrop'
import { PLACE_ZONE, placeDropData, type PlaceParent, type PlaceTarget, type PlaceValue } from '../drag/placeDrop'
import { useDragSurface } from '../drag/surfaces'
import { useOpenLayout } from '../objects/ListRows'
import { STARTERS, starterId, starterItem, type Starter } from '../starters/starterItems'
import { dropStarter, useStarters } from '../starters/startersStore'
import { single } from '../workspace/layout'
import { useBlockFlip } from './blockFlip'
import CardFace from './cards/cardFaces'
import { CARD_SIZE, cardOf } from './cards/cardStyles'
import { FOLDER_TILES } from './cards/FolderFace'
import { CHILDREN, ROOTS } from './childResources'
import FolderDraft from './FolderDraft'
import FolderModal from './FolderModal'
import ItemCard from './ItemCard'
import ResourceCard from './ResourceCard'
import RowHeader from './RowHeader'
import { SectionCardLook } from './SectionCard'
import { sortByDate, type SortChoice } from './sortByDate'
import { textureStyle, useTexture } from './textures'
import { groupByParent, groupByRoot, parentKeyOf, parentTypeOf, type Entry } from './tree'
import { useDashboardPage } from './useDashboardPage'
import { useOpenSections } from './useOpenSections'
import { useRowSort } from './useRowSort'

/** The page (and row) of what is in no project: the last one */
const ORPHANS = 'orphans'
/** Notes (like any resource with a sidebar section of its own) have a row of their own in each project */
const isNote = (r: AnyResource) => Boolean(r.surfaces.sidebar)
/** With more maps than this, their section is above the folders; else last */
const MAPS_LAST_UP_TO = 2

type Item = Record<string, unknown> & { id: string; createdAt?: string }
type Creating = { resource: AnyResource; initial?: Record<string, unknown> }
type Page = { id: string; title: string; entries: Entry[]; root: { resource: AnyResource; item: Item } | null }

const titleFieldOf = (resource: AnyResource) => resource.ui.fields.find((f) => f.heading)?.name
const keyOf = (entry: Entry) => `${entry.resource.name}:${entry.item.id}`

/**
 * Under the header: ONE project at a time (the arrows go through the projects, in the sidebar's order, and last Orphans: what is in no
 * project). Every section opens and closes with the arrow left of its name (Notes starts closed: only the cards' titles). A project's sections: Notes (the ones directly in it), Content (what is directly in it, the last changed first unless sorted otherwise),
 * Maps (above the folders when more than MAPS_LAST_UP_TO, else last) and a section per folder, with the folder's items. All the lists are
 * the ones the sidebar already holds: one request each, shared (useResourceLists).
 * `project`: the project the page was asked for (its panel: /projects/:id), shown first
 */
export default function DashboardSections({ project }: { project?: { resource: AnyResource; item: Item } }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const open = useOpenLayout()
  const { sortOf, setSort } = useRowSort()
  const [editing, setEditing] = useState<{ resource: AnyResource; id: string } | null>(null)
  const [creating, setCreating] = useState<Creating | null>(null)
  // A draft card floating beside a folder, from its + menu (one at a time)
  const [folderDraft, setFolderDraft] = useState<{ folderKey: string; resource: AnyResource; initial: Record<string, unknown>; landed?: boolean } | null>(null)
  // The folder opened (its cards in a modal)
  const [folder, setFolder] = useState<{ resource: AnyResource; id: string } | null>(null)
  // The cards a draft is settling onto: hidden until it has landed on them (`<resource>:<id>`)
  const [settling, setSettling] = useState<Set<string>>(new Set())

  const projectResource = ROOTS.find((r) => r.panelType === 'project')!
  const folderResource = CHILDREN.find((r) => r.ui.card === 'folder')!
  const mapResource = CHILDREN.find((r) => r.ui.card === 'map')!
  const [exampleMap] = useState(() => starterItem(STARTERS.find((s) => s.resource === 'maps')!))
  const projectMenu = useResourceMenu(projectResource)
  const folderMenu = useResourceMenu(folderResource)
  const roots = useResourceLists(ROOTS, { limit: PAGE_SIZE_DEFAULT })
  const kids = useResourceLists(CHILDREN, { limit: PAGE_SIZE_DEFAULT })

  const entries = useMemo(() => kids.lists.flatMap(({ resource, items }) => items.map((item) => ({ resource, item }) as Entry)), [kids.lists])
  // What is directly in each folder (or project), in the rows' order
  const contents = useMemo(() => new Map([...groupByParent(entries)].map(([key, list]) => [key, [...list].sort(compareEntries)])), [entries])

  // A new user (nothing at all yet) finds three starters in the Orphans page: cards only, made when first edited (features/starters)
  const { data: session } = authClient.useSession()
  const nothing = roots.lists.every((l) => l.items.length === 0) && kids.lists.every((l) => l.items.length === 0)
  const starters = useStarters(roots.ready && kids.ready, nothing)

  // The pages: a project each (and the asked one, when the list doesn't have it: someone else's), then the orphans
  const pages = useMemo(() => {
    const items = roots.lists.flatMap(({ resource, items }) => (items as Item[]).map((item) => ({ resource, item })))
    if (project && !items.some((r) => r.resource === project.resource && r.item.id === project.item.id)) items.unshift(project)
    const { byRoot, orphans } = groupByRoot(
      entries,
      items.map((r) => ({ resource: r.resource, items: [r.item] })),
    )
    const kidKeys = new Set(entries.map(keyOf))
    // A page's sections hold only what is directly in the project (or in nothing): what is in a folder shows in that folder's section
    const direct = (list: Entry[]) => list.filter((e) => !kidKeys.has(parentKeyOf(e) ?? '')).sort(compareEntries)
    const page = (id: string, title: string, all: Entry[], root: Page['root']): Page => ({ id, title, entries: direct(all), root })
    return [
      ...items.map((root) => {
        const id = `${root.resource.name}:${root.item.id}`
        return page(id, root.resource.ui.row.title(root.item), byRoot.get(id) ?? [], root)
      }),
      page(ORPHANS, 'Orphans', orphans, null),
    ]
  }, [roots.lists, entries, project])

  const location = useLocation()
  const asked = project ? `${project.resource.name}:${project.item.id}` : null
  const [pageId, setPageId] = useDashboardPage(session?.user.id, asked)
  // A click on the asked project's row in the sidebar, after the arrows went elsewhere, comes back to it
  useEffect(() => {
    if (asked) setPageId(asked)
  }, [asked, location.key])
  const { isOpen, setOpen } = useOpenSections(session?.user.id)
  const index = Math.max(0, pages.findIndex((p) => p.id === pageId))
  const page = pages[index]
  const root = page.root
  const step = (by: number) => setPageId(pages[(index + by + pages.length) % pages.length].id)

  const folders = page.entries.filter((e) => e.resource.ui.card === 'folder')
  const maps = page.entries.filter((e) => e.resource.ui.card === 'map')
  const notes = page.entries.filter((e) => isNote(e.resource))
  const content = page.entries.filter((e) => !isNote(e.resource) && e.resource.ui.card !== 'folder' && e.resource.ui.card !== 'map')

  useBlockFlip(rootRef, 'sections', `${page.id},${folders.map(keyOf).join(',')},${maps.length > MAPS_LAST_UP_TO}`)
  // Over the rows, a dragged object looks like a card
  useDragSurface('dash-sections', rootRef, (item) => <SectionCardLook label={item.label} icon={item.icon} />)

  // A card that can be a parent (a folder): dropped on its middle, an item goes inside it, as its last child
  const intoOf = (entry: Entry) => {
    const type = parentTypeOf(entry.resource, RESOURCES)
    return type ? { parent: { type, resource: entry.resource.name, id: entry.item.id }, list: () => contents.get(keyOf(entry)) ?? [] } : undefined
  }

  const openItem = (resource: AnyResource, id: string) => {
    if (resource.customPanel) open(single({ type: resource.panelType, id }))
    // A folder shows what is in it, as cards
    else if (resource.ui.card === 'folder') setFolder({ resource, id })
    else setEditing({ resource, id })
  }
  const openedFolder = folder && kids.lists.find((l) => l.resource === folder.resource)?.items.find((i) => String(i.id) === folder.id)

  // What can be added into a parent (none: into nothing, the orphans)
  const kindsFor = (parent: string | null) =>
    CHILDREN.filter((r) => !parent || r.parents?.some((p) => p.resource === parent)).map((r) => ({ value: r.name, label: r.ui.label, icon: r.ui.icon }))
  // A new item at the start of a list. Every list is loaded from its first item on, so a key before the first loaded one is before all
  const add = (name: string, parent: PlaceParent, list: Entry[], folderSection?: string) => {
    const resource = CHILDREN.find((r) => r.name === name)
    if (!resource) return
    // What is added must show: its section opens (a folder's, or the project's Notes / Maps / Content)
    const section = folderSection ?? (isNote(resource) ? 'Notes' : resource.ui.card === 'folder' ? null : resource.ui.card === 'map' ? 'Maps' : 'Content')
    if (section) setOpen(folderSection ?? `${page.id}:${section}`, true)
    const type = parent && resource.parents?.find((p) => p.resource === parent.resource)?.type
    setCreating({ resource, initial: { ...(type && parent ? parentFields({ type, id: parent.id }) : {}), position: positionAtStart(list) } })
  }

  const notesOpen = isOpen(`${page.id}:Notes`, false)

  /** An item's card. `place`: its row, for drops; without it (a sorted section) `scope` gives it its own drag id */
  const card = (entry: Entry, place?: { rowId: string; list: () => Entry[]; parent: PlaceParent }, scope?: string) => (
    <div
      key={keyOf(entry)}
      data-flip-card={scope ? undefined : keyOf(entry)}
      data-glide={scope ? undefined : `${entry.resource.panelType}:${entry.item.id}`}
      data-glide-in={scope ? undefined : 'dashboard'}
      className={`shrink-0 ${settling.has(keyOf(entry)) ? 'invisible' : ''}`}
    >
      <ItemCard
        resource={entry.resource}
        item={entry.item as Item}
        scope={scope}
        closed={!notesOpen && notes.includes(entry)}
        contents={contents
          .get(keyOf(entry))
          // (what a draft is making is the dashed tile's, until the card has flown into it)
          ?.filter((e) => !settling.has(keyOf(e)))
          .slice(0, FOLDER_TILES)}
        pending={folderDraft?.folderKey === keyOf(entry) && !folderDraft.landed}
        onDraftIn={(kind) => {
          const type = parentTypeOf(entry.resource, RESOURCES)
          if (type) setFolderDraft({ folderKey: keyOf(entry), resource: kind, initial: { ...parentFields({ type, id: entry.item.id }), position: positionAtStart(contents.get(keyOf(entry)) ?? []) } })
        }}
        onOpen={() => openItem(entry.resource, String(entry.item.id))}
        place={place ? { kind: 'card', entry, ...place, into: intoOf(entry) } : undefined}
      />
    </div>
  )
  /** The cards of a section, in its sort; in the manual order they take drops before and after them */
  const cardsOf = (list: Entry[], choice: SortChoice | null, rowId: string, all: () => Entry[], parent: PlaceParent) => {
    const entryOf = new Map(list.map((e) => [e.item, e]))
    const sort = choice === 'manual' ? null : choice
    // sortByDate gives items back; the entry of each (its resource) is found again by identity
    return sortByDate(
      list.map((e) => e.item as Item),
      sort,
    ).map((item) => card(entryOf.get(item)!, sort ? undefined : { rowId, list: all, parent }, sort ? 'sorted' : undefined))
  }

  const pageParent: PlaceParent = root ? { type: parentTypeOf(root.resource, RESOURCES) ?? '', resource: root.resource.name, id: root.item.id } : null
  const pageSort = sortOf(page.id)
  const pageList = () => page.entries
  const loading = !kids.ready || !roots.ready

  // (the example map goes with the maps, the example articles with the content)
  const starterCards = (maps: boolean) =>
    page.id === ORPHANS
      ? starters.filter((s) => (s.resource === 'maps') === maps).map((starter) => (
          <div key={starter.key} className="shrink-0">
            <StarterCard starter={starter} onOpen={() => open(single({ type: resourceByName(starter.resource)!.panelType, id: starterId(starter.key) }))} onDelete={() => session && dropStarter(session.user.id, starter.key)} />
          </div>
        ))
      : []
  const exampleMaps = starterCards(true)

  /** The arrow of a section: in the margin left of its name (which it does not move): faint, full while the pointer is on its header */
  const toggle = (id: string, name: string, open: boolean) => (
    <span className="absolute top-1/2 right-full flex -translate-y-1/2 opacity-40 transition-opacity group-hover/section:opacity-100 focus-within:opacity-100">
      <IconButton icon={open ? ExpandIcon : ForwardIcon} label={`${open ? 'Hide' : 'Show'} ${name}`} bigIcon aria-expanded={open} onClick={() => setOpen(id, !open)} />
    </span>
  )

  /** Content or Maps: the page's items of some kind (a drop on it goes into the page's project) */
  const pageSection = (name: 'Content' | 'Maps', list: Entry[], empty: ReactNode, extra: ReactNode[] = []) => {
    const id = `${page.id}:${name}`
    const open = isOpen(id)
    return (
      <RowSection key={id} id={id} title={name} place={{ kind: 'row', rowId: id, list: pageList, parent: pageParent }}>
        {name === 'Maps' ? (
          // Maps have their own Sort by and Add, as a folder's section
          <RowHeader
            small
            toggle={toggle(id, name, open)}
            name={name}
            sort={sortOf(id)}
            onSort={(next) => setSort(id, next)}
            create={{ kinds: kindsFor(root?.resource.name ?? null).filter((k) => k.value === mapResource.name), onCreate: (kind) => add(kind, pageParent, page.entries, id) }}
          />
        ) : (
          <SectionTitle toggle={toggle(id, name, open)}>{name}</SectionTitle>
        )}
        {open && (
          <Strip wrap={name === 'Content'}>
            {loading ? <Placeholder>Loading…</Placeholder> : list.length === 0 && extra.length === 0 ? empty : cardsOf(list, name === 'Content' ? (pageSort ?? 'updated') : (sortOf(id) ?? pageSort), id, pageList, pageParent)}
            {extra}
          </Strip>
        )}
      </RowSection>
    )
  }
  // With no map yet, a mock-up of one (the example map's card, faint): a click on it makes a map here
  const makeMap = () => add(mapResource.name, pageParent, page.entries, `${page.id}:Maps`)
  const mapsSection = pageSection(
    'Maps',
    maps,
    <div className="shrink-0 opacity-50 transition-opacity hover:opacity-90 focus-within:opacity-90">
      <CardFace
        resource={mapResource}
        item={exampleMap}
        title={exampleMap.title}
        className="cursor-pointer"
        box={{
          role: 'button',
          tabIndex: 0,
          'aria-label': 'Create a map',
          onClick: makeMap,
          onKeyDown: (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            makeMap()
          },
        }}
      />
    </div>,
    exampleMaps,
  )

  return (
    <div ref={rootRef} data-flip-root="sections" className="flex flex-col gap-xl">
      <StickyBar>
        <RowHeader
          key={page.id}
          lead={
            <span className="absolute top-1/2 right-full me-2 flex -translate-y-1/2 items-center in-data-narrow:static in-data-narrow:translate-y-0">
              <IconButton icon={BackIcon} label="Previous project" bigIcon onClick={() => step(-1)} disabled={pages.length < 2} />
              <IconButton icon={ForwardIcon} label="Next project" bigIcon onClick={() => step(1)} disabled={pages.length < 2} />
            </span>
          }
          name={page.title}
          reflowId={`header:${page.id}`}
          onRename={root && titleFieldOf(root.resource) ? (name) => void actionsOf(root.resource).update(root.item.id, { [titleFieldOf(root.resource)!]: name }).catch(() => {}) : undefined}
          menu={root ? projectMenu.menuOf({ id: root.item.id, title: page.title, pinned: root.resource.ui.row.pinned?.(root.item) }) : undefined}
          sort={pageSort}
          onSort={(next) => setSort(page.id, next)}
          create={{ kinds: kindsFor(root?.resource.name ?? null), onCreate: (name) => add(name, pageParent, page.entries) }}
        />
      </StickyBar>

      <RowSection id={`${page.id}:Notes`} title="Notes" place={{ kind: 'row', rowId: `${page.id}:Notes`, list: pageList, parent: pageParent }}>
        <SectionTitle toggle={toggle(`${page.id}:Notes`, 'Notes', notesOpen)}>Notes</SectionTitle>
        {/* Closed, each card is drawn short: its title and a line */}
        {loading || notes.length === 0 ? (
          notesOpen && <p className="py-4 text-body text-fg-subtle">{loading ? 'Loading…' : 'No notes here'}</p>
        ) : (
          <div
            className={`-mx-2 flex snap-x gap-lg overflow-x-auto px-2 py-3`}
          >
            {cardsOf(notes, pageSort, `${page.id}:Notes`, pageList, pageParent)}
          </div>
        )}
      </RowSection>

      {pageSection('Content', content, <Placeholder>{root ? 'Nothing in this project yet' : 'Nothing here'}</Placeholder>, starterCards(false))}
      {maps.length > MAPS_LAST_UP_TO && mapsSection}

      {folders.map((entry) => {
        const id = `${page.id}:${keyOf(entry)}`
        const inside = contents.get(keyOf(entry)) ?? []
        const list = () => contents.get(keyOf(entry)) ?? []
        const parent: PlaceParent = { type: parentTypeOf(entry.resource, RESOURCES) ?? '', resource: entry.resource.name, id: entry.item.id }
        const title = entry.resource.ui.row.title(entry.item)
        const field = titleFieldOf(entry.resource)
        return (
          <RowSection key={id} id={id} title={title} place={{ kind: 'row', rowId: id, list, parent }}>
            <RowHeader
              small
              toggle={toggle(id, title, isOpen(id))}
              name={title}
              reflowId={`header:${id}`}
              onRename={field ? (name) => void actionsOf(entry.resource).update(entry.item.id, { [field]: name }).catch(() => {}) : undefined}
              menu={folderMenu.menuOf({ id: entry.item.id, title, pinned: entry.item.pinned === true })}
              sort={sortOf(id)}
              onSort={(next) => setSort(id, next)}
              create={{ kinds: kindsFor(entry.resource.name), onCreate: (name) => add(name, parent, list(), id) }}
            />
            {isOpen(id) && <Strip>{inside.length === 0 ? <Placeholder>Drop objects here</Placeholder> : cardsOf(inside, sortOf(id), id, list, parent)}</Strip>}
          </RowSection>
        )
      })}

      {maps.length <= MAPS_LAST_UP_TO && mapsSection}

      <Button tone="gray" iconRight={AddIcon} onClick={() => setCreating({ resource: projectResource })} className="ui-font-smooth self-center">
        Create project
      </Button>
      {kids.hasMore && (
        <Button variant="underline" onClick={kids.loadMore} className="self-start">
          Load more items
        </Button>
      )}
      {projectMenu.dialogs}
      {folderMenu.dialogs}
      {folderDraft && (
        <FolderDraft
          key={folderDraft.folderKey + folderDraft.resource.name}
          folderKey={folderDraft.folderKey}
          resource={folderDraft.resource}
          initial={folderDraft.initial}
          onCreated={(id) => setSettling((all) => new Set(all).add(`${folderDraft.resource.name}:${id}`))}
          onLanded={() => {
            setFolderDraft((d) => d && { ...d, landed: true })
            setSettling((all) => (all.size ? new Set() : all))
          }}
          onDone={() => {
            setFolderDraft(null)
            setSettling((all) => (all.size ? new Set() : all))
          }}
        />
      )}
      {folder && openedFolder && (
        <FolderModal
          resource={folder.resource}
          item={openedFolder as Item}
          entries={contents.get(`${folder.resource.name}:${folder.id}`) ?? []}
          contentsOf={(entry) => contents.get(keyOf(entry))?.slice(0, FOLDER_TILES)}
          onOpen={(entry) => openItem(entry.resource, String(entry.item.id))}
          onClose={() => setFolder(null)}
        />
      )}
      {editing && <ResourceModal resource={editing.resource} itemId={editing.id} onClose={() => setEditing(null)} />}
      {creating && (
        <ResourceCreateDialog
          resource={creating.resource}
          initial={creating.initial}
          // A new project is the one shown
          onCreated={creating.resource === projectResource ? (item) => setPageId(`${projectResource.name}:${item.id}`) : undefined}
          onClose={() => setCreating(null)}
        />
      )}
    </div>
  )
}

/** How far past the sections the stuck bar reaches on each side at most (px), and at least (the page's own padding) */
const REACH = 96
const REST = 16
/** The room the arrows need left of the name to hang there (px) */
const ARROWS = 84

/**
 * The project's header (its name, the arrows, Sort by, Add): its name is in line with the sections' names, the arrows hang left of it
 * (beside it where there is no room). It stays at the top while its sections scroll under it; stuck, it gets a backing in the picked
 * texture pack and grows wider, into the margins there are
 */
function StickyBar({ children }: { children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  // The room beside the sections' contents, up to the page's edge (px)
  const [room, setRoom] = useState(REST)
  const texture = useTexture()
  const tile = useMemo(() => textureStyle(texture), [texture])
  // Stuck: the mark just above the bar has scrolled out
  useEffect(() => {
    if (!mark.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting))
    observer.observe(mark.current)
    return () => observer.disconnect()
  }, [])
  // (measured from the page, so a narrow pane gets no sideways scroll)
  useEffect(() => {
    const own = mark.current
    const page = own?.closest<HTMLElement>('[data-dashboard]')
    if (!own || !page || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setRoom((page.clientWidth - own.clientWidth) / 2))
    observer.observe(page)
    return () => observer.disconnect()
  }, [])
  const reach = stuck ? Math.max(REST, Math.min(REACH, room - 8)) : REST
  const [outline, light] = texture.edge
  const backing = {
    backgroundColor: texture.base,
    // the pack's tile, a little darker than the table under it
    backgroundImage: `linear-gradient(rgb(0 0 0 / 0.3), rgb(0 0 0 / 0.3)), ${tile.backgroundImage}`,
    backgroundSize: `auto, ${tile.backgroundSize}`,
    boxShadow: `inset 0 -2px 0 ${light}, 0 2px 0 ${outline}, 0 8px 16px rgb(0 0 0 / 0.45)`,
  }
  return (
    // (one box, so the sections' gap is not counted twice; `contents` lets the bar stick over all of them)
    <div className="contents">
      <div ref={mark} aria-hidden className="-mb-(--spacing-xl) h-px" />
      <div
        data-narrow={room < ARROWS || undefined}
        className="sticky top-0 z-30 py-3 pr-4 transition-[margin,padding] duration-300 ease-out motion-reduce:transition-none"
        // (the padding on the left takes back what the margin gives: the name stays in line with the sections')
        style={{ marginInline: -reach, paddingLeft: reach, ...(stuck ? backing : {}) }}
      >
        {children}
      </div>
    </div>
  )
}

/** A section's name, in the map cards' title font */
function SectionTitle({ toggle, children }: { toggle?: ReactNode; children: ReactNode }) {
  return (
    <div className="group/section relative flex items-center">
      {toggle}
      <h3 className="font-(family-name:--font-pixel) text-[24px] leading-6 font-medium [text-shadow:0_2.5px_0_#000]">{children}</h3>
    </div>
  )
}

/** A section's cards: one row that scrolls sideways, or (`wrap`) as many rows as they need */
function Strip({ wrap = false, children }: { wrap?: boolean; children: ReactNode }) {
  return <div className={`-mx-2 flex min-h-[17rem] gap-lg px-2 pt-4 pb-4 ${wrap ? 'flex-wrap' : 'snap-x overflow-x-auto'}`}>{children}</div>
}

/** A starter's card: its resource's look, from the starter's values; its ⋯ has only Delete (it is not on the server: it just goes) */
function StarterCard({ starter, onOpen, onDelete }: { starter: Starter; onOpen: () => void; onDelete: () => void }) {
  const resource = resourceByName(starter.resource)!
  const [item] = useState(() => starterItem(starter))
  return <ResourceCard resource={resource} item={item} onOpen={onOpen} menu={[[{ label: 'Delete', icon: DeleteIcon, danger: true, onClick: onDelete }]]} />
}

/** A row: an object dropped on it (not on a card) goes at its end, into its project (the Orphans row: out of its project) */
function RowSection({ id, title, place, children }: { id: string; title: string; place: PlaceTarget; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `dash-row:${id}`, data: placeDropData(place) })
  const { target } = useObjectDrop()
  const over = target?.zone === PLACE_ZONE && (target.value as unknown as PlaceValue).mark === `row:${id}`
  return (
    <section
      ref={setNodeRef}
      data-dash-block={id}
      aria-label={title}
      className={`relative flex flex-col rounded-(--btn-radius) outline-2 outline-offset-4 transition-[opacity,outline-color] ${over ? 'bg-drop/10 outline-drop/55' : 'outline-transparent'}`}
    >
      {children}
    </section>
  )
}

function Placeholder({ children }: { children: ReactNode }) {
  return (
    <p className={`${cardOf(CARD_SIZE)} items-center justify-center border border-dashed border-line-strong text-body text-fg-subtle shadow-none ring-0`}>{children}</p>
  )
}
