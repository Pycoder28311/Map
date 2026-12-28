import { useDroppable } from '@dnd-kit/core'
import { PAGE_SIZE_DEFAULT } from '@map/shared/page-size'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import { AddIcon, DeleteIcon, DragHandleIcon, ExpandIcon, ForwardIcon, OpenExternalIcon, TwoColumnsIcon, TwoRowsIcon, BackIcon } from '../../components/ui/icons/icons'
import ResourceCreateDialog from '../../components/ui/resource/ResourceCreateDialog'
import ResourceModal from '../../components/ui/resource/ResourceModal'
import { authClient } from '../../lib/auth-client'
import { useResourceMenu } from '../../lib/resource/actions'
import { actionsOf, useResourceLists } from '../../lib/resource/hooks'
import { parentFields } from '../../lib/resource/parent'
import { compareEntries, positionAtStart } from '../../lib/resource/reorder'
import { RESOURCES, resourceByName } from '../../resources/registry'
import type { TreeMenuGroup } from '../../components/ui/tree/types'
import type { AnyResource } from '../../resources/types'
import { useObjectDrop } from '../drag/objectDrop'
import { PLACE_ZONE, placeDropData, type PlaceParent, type PlaceTarget, type PlaceValue } from '../drag/placeDrop'
import { useDragSurface } from '../drag/surfaces'
import { useOpenLayout } from '../objects/ListRows'
import { defaultProjectOf, useSelectedProject } from '../projects/selectedProject'
import { STARTERS, starterId, starterItem, type Starter } from '../starters/starterItems'
import { dropStarter, useStarters } from '../starters/startersStore'
import { single } from '../workspace/layout'
import { useBlockFlip } from './blockFlip'
import CardFace from './cards/cardFaces'
import CardMenu from './cards/CardMenu'
import { CARD_SIZE, cardOf } from './cards/cardStyles'
import { FOLDER_TILES } from './cards/FolderFace'
import { CHILDREN, ROOTS } from './childResources'
import FolderDraft from './FolderDraft'
import FolderModal from './FolderModal'
import ItemCard from './ItemCard'
import ResourceCard from './ResourceCard'
import RowHeader from './RowHeader'
import ToolGroup from './ToolGroup'
import { SectionCardLook } from './SectionCard'
import { sortByDate, type SortChoice } from './sortByDate'
import { groupByParent, groupByRoot, parentKeyOf, parentTypeOf, type Entry } from './tree'
import { DEFAULT_PROJECT_TITLE, useDefaultProject } from './useDefaultProject'
import { useOpenSections } from './useOpenSections'
import { useRowSort } from './useRowSort'
import { useSectionLayout } from './useSectionLayout'
import { useSectionOrder } from './useSectionOrder'

/** The page shown while the default project of a user with none is being made (useDefaultProject) */
const NO_PROJECT = 'none'
/** Notes (like any resource with a sidebar section of its own) have a row of their own in each project */
const isNote = (r: AnyResource) => Boolean(r.surfaces.sidebar)

type Item = Record<string, unknown> & { id: string; createdAt?: string }
type Creating = { resource: AnyResource; initial?: Record<string, unknown> }
type Page = { id: string; title: string; entries: Entry[]; root: { resource: AnyResource; item: Item } | null }

const titleFieldOf = (resource: AnyResource) => resource.ui.fields.find((f) => f.heading)?.name
const keyOf = (entry: Entry) => `${entry.resource.name}:${entry.item.id}`

/**
 * Under the header: ONE project at a time (the arrows go through the projects, in the sidebar's order). There is always one: a user with
 * none gets "My project" (useDefaultProject). What is in no project shows in the default one, the oldest of the user's own. Notes opens and closes with the arrow left of its name (it starts closed: only the cards' titles); a project's sections are dragged into order by the six dots left of theirs. Above the header, the notes of every project (global). A project's sections: Content (what is directly in it, the last changed first unless sorted otherwise)
 * beside Maps (two columns; under each other where there is no room) and a section per folder, with the folder's items. All the lists are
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
  const noteResource = CHILDREN.find(isNote)!
  const [exampleMap] = useState(() => starterItem(STARTERS.find((s) => s.resource === 'maps')!))
  const projectMenu = useResourceMenu(projectResource)
  const folderMenu = useResourceMenu(folderResource)
  const roots = useResourceLists(ROOTS, { limit: PAGE_SIZE_DEFAULT })
  const kids = useResourceLists(CHILDREN, { limit: PAGE_SIZE_DEFAULT })

  const entries = useMemo(() => kids.lists.flatMap(({ resource, items }) => items.map((item) => ({ resource, item }) as Entry)), [kids.lists])
  // What is directly in each folder (or project), in the rows' order
  const contents = useMemo(() => new Map([...groupByParent(entries)].map(([key, list]) => [key, [...list].sort(compareEntries)])), [entries])

  // A new user (nothing at all yet) finds three starters in the default project: cards only, made when first edited (features/starters)
  const { data: session } = authClient.useSession()
  const nothing = roots.lists.every((l) => l.items.length === 0) && kids.lists.every((l) => l.items.length === 0)
  const starters = useStarters(roots.ready && kids.ready, nothing)
  useDefaultProject(projectResource, session?.user.id, roots.ready && roots.lists.every((l) => l.items.length === 0))

  // The pages: a project each (and the asked one, when the list doesn't have it: someone else's)
  const { pages, homeId } = useMemo(() => {
    const items = roots.lists.flatMap(({ resource, items }) => (items as Item[]).map((item) => ({ resource, item })))
    const oldest = defaultProjectOf(items.map((r) => r.item))
    const home = items.find((r) => r.item === oldest)
    const homeId = home ? `${home.resource.name}:${home.item.id}` : NO_PROJECT
    if (project && !items.some((r) => r.resource === project.resource && r.item.id === project.item.id)) items.unshift(project)
    const { byRoot, orphans } = groupByRoot(
      entries,
      items.map((r) => ({ resource: r.resource, items: [r.item] })),
    )
    const kidKeys = new Set(entries.map(keyOf))
    // A page's sections hold only what is directly in the project (or in nothing): what is in a folder shows in that folder's section
    const direct = (list: Entry[]) => list.filter((e) => !kidKeys.has(parentKeyOf(e) ?? '')).sort(compareEntries)
    const page = (id: string, title: string, all: Entry[], root: Page['root']): Page => ({ id, title, entries: direct(all), root })
    const pages = items.map((root) => {
      const id = `${root.resource.name}:${root.item.id}`
      const own = byRoot.get(id) ?? []
      return page(id, root.resource.ui.row.title(root.item), id === homeId ? [...own, ...orphans] : own, root)
    })
    if (!home) pages.push(page(NO_PROJECT, DEFAULT_PROJECT_TITLE, orphans, null))
    return { pages, homeId }
  }, [roots.lists, entries, project])

  const location = useLocation()
  const asked = project ? `${project.resource.name}:${project.item.id}` : null
  const [pageId, setPageId] = useSelectedProject(session?.user.id)
  // A click on the asked project's row in the sidebar, after the arrows went elsewhere, comes back to it
  useEffect(() => {
    if (asked) setPageId(asked)
  }, [asked, location.key, session?.user.id])
  const { isOpen, setOpen } = useOpenSections(session?.user.id)
  const index = Math.max(0, pages.findIndex((p) => p.id === pageId))
  const page = pages[index]
  const root = page.root
  const step = (by: number) => setPageId(pages[(index + by + pages.length) % pages.length].id)

  const folders = page.entries.filter((e) => e.resource.ui.card === 'folder')
  const maps = page.entries.filter((e) => e.resource.ui.card === 'map')
  const notes = entries.filter((e) => isNote(e.resource)).sort(compareEntries)
  // A drop on the notes' row only reorders: a note keeps its project
  const notesPlace: PlaceTarget = { kind: 'row', rowId: 'Notes', list: () => notes, only: noteResource.name }
  const content = page.entries.filter((e) => !isNote(e.resource) && e.resource.ui.card !== 'folder' && e.resource.ui.card !== 'map')

  // The project's sections, in the order the user dragged them into
  const sectionIds = [`${page.id}:Content`, `${page.id}:Maps`, ...folders.map((e) => `${page.id}:${keyOf(e)}`)]
  const { order, drag, handle } = useSectionOrder(session?.user.id, page.id, sectionIds)
  const [layout, setLayout] = useSectionLayout(session?.user.id)
  const rows = layout === 'rows'
  useBlockFlip(rootRef, 'sections', `${page.id},${layout},${order.join(',')}`)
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

  // What can be added into a parent (none: into nothing, while there is no project yet)
  const kindsFor = (parent: string | null) =>
    CHILDREN.filter((r) => !parent || r.parents?.some((p) => p.resource === parent)).map((r) => ({ value: r.name, label: r.ui.label, icon: r.ui.icon }))
  // A new item at the start of a list. Every list is loaded from its first item on, so a key before the first loaded one is before all
  const add = (name: string, parent: PlaceParent, list: Entry[]) => {
    const resource = CHILDREN.find((r) => r.name === name)
    if (!resource) return
    // A note that is added must show: Notes opens
    if (isNote(resource)) setOpen('Notes', true)
    const type = parent && resource.parents?.find((p) => p.resource === parent.resource)?.type
    setCreating({ resource, initial: { ...(type && parent ? parentFields({ type, id: parent.id }) : {}), position: positionAtStart(list) } })
  }

  const notesOpen = isOpen('Notes', false)

  /** An item's card. `place`: its row, for drops; without it (a sorted section) `scope` gives it its own drag id */
  const card = (entry: Entry, place?: { rowId: string; list: () => Entry[]; parent?: PlaceParent }, scope?: string) => (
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
  const cardsOf = (list: Entry[], choice: SortChoice | null, rowId: string, all: () => Entry[], parent: PlaceParent | undefined) => {
    const entryOf = new Map(list.map((e) => [e.item, e]))
    const sort = choice === 'manual' ? null : choice
    // sortByDate gives items back; the entry of each (its resource) is found again by identity
    return sortByDate(
      list.map((e) => e.item as Item),
      sort,
    ).map((item) => card(entryOf.get(item)!, sort ? undefined : { rowId, list: all, parent }, sort ? 'sorted' : undefined))
  }

  const pageParent: PlaceParent = root ? { type: parentTypeOf(root.resource, RESOURCES) ?? '', resource: root.resource.name, id: root.item.id } : null
  const pageList = () => page.entries
  const loading = !kids.ready || !roots.ready

  // (the example map goes with the maps, the example articles with the content)
  const starterCards = (maps: boolean) =>
    page.id === homeId
      ? starters.filter((s) => (s.resource === 'maps') === maps).map((starter) => (
          <div key={starter.key} className="shrink-0">
            <StarterCard starter={starter} onOpen={() => open(single({ type: resourceByName(starter.resource)!.panelType, id: starterId(starter.key) }))} onDelete={() => session && dropStarter(session.user.id, starter.key)} />
          </div>
        ))
      : []
  const exampleMaps = starterCards(true)

  /** What hangs in the margin left of a section's name (which it does not move): faint, full while the pointer is on its header */
  const hanging = (button: ReactNode) => (
    <span className="absolute top-1/2 right-full flex -translate-y-1/2 opacity-0 transition-opacity duration-200 group-hover/block:opacity-100 focus-within:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100">{button}</span>
  )
  // (the handle: before a section's name, only while the pointer is on its section: it takes its room then, pushing the name)
  const grip = (id: string, name: string) => (
    <span className="flex w-0 shrink-0 overflow-hidden opacity-0 transition-[width,opacity] duration-200 ease-out group-hover/block:w-[46px] group-hover/block:opacity-100 focus-within:w-[46px] focus-within:opacity-100 motion-reduce:transition-none [@media(hover:none)]:w-[46px] [@media(hover:none)]:opacity-100">
      <IconButton icon={DragHandleIcon} label={`Move ${name}`} bigIcon className="dash-icon cursor-grab touch-none" {...handle(id)} />
    </span>
  )
  const dragOf = (id: string) => ({ order: id, dragged: drag?.id === id, target: drag !== null && drag.over === id && drag.id !== id })

  // With no map yet, a mock-up of one (the example map's card): a click on it opens the example map's page, where the first change
  // makes it (features/starters/StarterMap.tsx)
  const openExample = () => open(single({ type: mapResource.panelType, id: starterId('map') }))
  const emptyMaps = (
    <div className="shrink-0">
      <CardFace
        resource={mapResource}
        item={exampleMap}
        title={exampleMap.title}
        className="cursor-pointer"
        marks={<CardMenu look="map" title={exampleMap.title} groups={[[{ label: 'Open', icon: OpenExternalIcon, onClick: openExample }, { label: 'New map', icon: AddIcon, onClick: () => add(mapResource.name, pageParent, page.entries) }]]} />}
        box={{
          role: 'button',
          tabIndex: 0,
          'aria-label': 'Open the example map',
          onClick: openExample,
          onKeyDown: (e) => {
            // (not of its ⋯)
            if (e.target !== e.currentTarget) return
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            openExample()
          },
        }}
      />
    </div>
  )

  /** Content or Maps: the page's items of some kind (a drop on it goes into the page's project). Half a row each */
  const pageSection = (name: 'Content' | 'Maps', list: Entry[], empty: ReactNode, extra: ReactNode[], className: string) => {
    const id = `${page.id}:${name}`
    // Content: the last changed first, until sorted otherwise
    const choice = sortOf(id) ?? (name === 'Content' ? 'updated' : null)
    const isMap = (kind: string) => kind === mapResource.name
    const kinds = kindsFor(root?.resource.name ?? null).filter((k) => (name === 'Maps' ? isMap(k.value) : !isMap(k.value) && k.value !== noteResource.name))
    return (
      <RowSection key={id} id={id} title={name} className={className} {...dragOf(id)} place={{ kind: 'row', rowId: id, list: pageList, parent: pageParent }}>
        <RowHeader
          small
          toggle={grip(id, name)}
          name={name}
          sort={sortOf(id)}
          onSort={(next) => setSort(id, next)}
          create={{ kinds: name === 'Maps' ? kinds.map((k) => ({ ...k, label: 'New' })) : kinds, menu: name === 'Content' ? 'New' : undefined, onCreate: (kind) => add(kind, pageParent, page.entries) }}
        />
        <Strip wrap={!rows}>
          {loading ? <Placeholder>Loading…</Placeholder> : list.length === 0 && extra.length === 0 ? empty : cardsOf(list, choice, id, pageList, pageParent)}
          {extra}
        </Strip>
      </RowSection>
    )
  }

  const folderSection = (entry: Entry, className: string) => {
    const id = `${page.id}:${keyOf(entry)}`
    const inside = contents.get(keyOf(entry)) ?? []
    const list = () => contents.get(keyOf(entry)) ?? []
    const parent: PlaceParent = { type: parentTypeOf(entry.resource, RESOURCES) ?? '', resource: entry.resource.name, id: entry.item.id }
    const title = entry.resource.ui.row.title(entry.item)
    const field = titleFieldOf(entry.resource)
    return (
      <RowSection key={id} id={id} title={title} className={className} {...dragOf(id)} place={{ kind: 'row', rowId: id, list, parent }}>
        <RowHeader
          small
          toggle={grip(id, title)}
          name={title}
          reflowId={`header:${id}`}
          onRename={field ? (name) => void actionsOf(entry.resource).update(entry.item.id, { [field]: name }).catch(() => {}) : undefined}
          // (no Add in its ⋯: the header's buttons are right there)
          menu={withoutAdd(folderMenu.menuOf({ id: entry.item.id, title, pinned: entry.item.pinned === true }))}
          sort={sortOf(id)}
          onSort={(next) => setSort(id, next)}
          // One Add menu (a note is added from Notes or the project's header)
          create={{ kinds: kindsFor(entry.resource.name).filter((k) => k.value !== noteResource.name), menu: 'Add', onCreate: (name) => add(name, parent, list()) }}
        />
        <Strip>{inside.length === 0 ? <Placeholder>Drop objects here</Placeholder> : cardsOf(inside, sortOf(id), id, list, parent)}</Strip>
      </RowSection>
    )
  }

  // Content and Maps are half a row each: next to each other they share one; a half on its own takes it all
  const isHalf = (id: string) => id === `${page.id}:Content` || id === `${page.id}:Maps`
  const halves = order.filter(isHalf)
  const paired = halves.length === 2 && Math.abs(order.indexOf(halves[0]) - order.indexOf(halves[1])) === 1
  const sections = order.map((id) => {
    const className = isHalf(id) && paired && !rows ? '' : '@[40rem]:col-span-2'
    if (id === `${page.id}:Content`) return pageSection('Content', content, <Placeholder>{root ? 'Nothing in this project yet' : 'Nothing here'}</Placeholder>, starterCards(false), className)
    if (id === `${page.id}:Maps`) return pageSection('Maps', maps, emptyMaps, exampleMaps, className)
    return folderSection(folders.find((e) => `${page.id}:${keyOf(e)}` === id)!, className)
  })

  return (
    // (its own layer, so the sections' shades stay behind them)
    <div ref={rootRef} data-flip-root="sections" className="isolate flex flex-col gap-xl">
      {/* Above the project: the notes of every project */}
      <RowSection id="Notes" title="Notes" place={notesPlace} plain className={`${SPREAD} border-x-0 px-0!`}>
        <RowHeader
          small
          toggle={hanging(<IconButton icon={notesOpen ? ExpandIcon : ForwardIcon} label={`${notesOpen ? 'Hide' : 'Show'} Notes`} bigIcon aria-expanded={notesOpen} className="dash-icon ui-hover-plain" onClick={() => setOpen('Notes', !notesOpen)} />)}
          name="Notes"
          create={{ kinds: kindsFor(root?.resource.name ?? null).filter((k) => k.value === noteResource.name), onCreate: (kind) => add(kind, pageParent, page.entries) }}
        />
        {/* Closed, each card is drawn short: its title and a line */}
        {loading || notes.length === 0 ? (
          notesOpen && <p className="py-4 text-body text-fg-subtle">{loading ? 'Loading…' : 'No notes yet'}</p>
        ) : (
          <div className="-mx-2 flex snap-x gap-lg overflow-x-auto px-2 pt-3 pb-2">{cardsOf(notes, sortOf('Notes'), 'Notes', () => notes, undefined)}</div>
        )}
      </RowSection>

      <StickyBar>
        <RowHeader
          key={page.id}
          lead={
            <span className={`wood-lead flex w-[60px] shrink-0 items-center justify-end overflow-hidden pe-1 in-data-narrow:w-0 in-data-narrow:pe-0 ${pages.length < 2 ? 'group-hover/section:w-[46px]! focus-within:w-[46px]! [@media(hover:none)]:w-[46px]!' : 'group-hover/section:w-[88px]! focus-within:w-[88px]! [@media(hover:none)]:w-[88px]!'} in-data-stuck:w-auto! in-data-stuck:pe-0! transition-[width,opacity] duration-200 in-data-stuck:opacity-100! group-hover/section:opacity-100 focus-within:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:opacity-0`}>
              <ToolGroup>
                {/* With no second project to go to, the arrows are a + that makes one */}
                {pages.length < 2 ? (
                  <IconButton icon={AddIcon} label="Add a project" className="dash-icon" onClick={() => setCreating({ resource: projectResource })} />
                ) : (
                  [
                    <IconButton key="back" icon={BackIcon} label="Previous project" className="dash-icon" onClick={() => step(-1)} />,
                    <IconButton key="next" icon={ForwardIcon} label="Next project" className="dash-icon" onClick={() => step(1)} />,
                  ]
                )}
              </ToolGroup>
            </span>
          }
          name={page.title}
          reflowId={`header:${page.id}`}
          onRename={root && titleFieldOf(root.resource) ? (name) => void actionsOf(root.resource).update(root.item.id, { [titleFieldOf(root.resource)!]: name }).catch(() => {}) : undefined}
          // (no Add in its ⋯: the header's Add is right there)
          menu={root ? withoutAdd(projectMenu.menuOf({ id: root.item.id, title: page.title, pinned: root.resource.ui.row.pinned?.(root.item) })) : undefined}
          aside={
            <span className="layout-switch wood-tools me-4 flex gap-1 transition-opacity duration-200 motion-reduce:transition-none in-data-stuck:opacity-100! [@media(hover:hover)]:opacity-0 group-hover/section:opacity-100 focus-within:opacity-100">
              <span className="wood-tile flex items-center justify-center">
                <IconButton icon={TwoColumnsIcon} label="Show sections in columns" className="dash-icon" aria-pressed={!rows} bigIcon onClick={() => setLayout('columns')} />
              </span>
              <span className="wood-tile flex items-center justify-center">
                <IconButton icon={TwoRowsIcon} label="Show sections as rows" className="dash-icon" aria-pressed={rows} bigIcon onClick={() => setLayout('rows')} />
              </span>
            </span>
          }
          create={{ kinds: kindsFor(root?.resource.name ?? null), onCreate: (name) => add(name, pageParent, page.entries) }}
        />
      </StickyBar>

      {/* The project's sections, the gap under one and beside it the same (16px). Content and Maps are side by side where each
          holds a column of cards at least (312px, so a list of 40rem: two columns of cards each from 73.5rem); else (a phone) under each other */}
      <div className="@container">
        <div className={`${SPREAD} grid grid-cols-1 gap-4 @[40rem]:grid-cols-2`}>{sections}</div>
      </div>

      <Button tone="gray" iconRight={AddIcon} onClick={() => setCreating({ resource: projectResource })} className="self-center">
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

/** The room the arrows and the panel's side need left of the name to hang there (px) */
const HANG = 82

/**
 * The project's header (its name, the arrows, Sort by, Add): its name is in line with the sections' names, the arrows hang left of it
 * (where there is no room, the panel starts in line with them instead). It stays at the top while its sections scroll under it; stuck, its
 * two wooden panels appear (styles/woodHeader.css) and move 40px apart each, as far as there is room (`--beside`)
 */
function StickyBar({ children }: { children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [room, setRoom] = useState(0)
  // Stuck: the mark just above the bar has scrolled out
  useEffect(() => {
    if (!mark.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting))
    observer.observe(mark.current)
    return () => observer.disconnect()
  }, [])
  // The room beside the sections' contents, up to the page's edge
  useEffect(() => {
    const own = mark.current
    const page = own?.closest<HTMLElement>('[data-dashboard]')
    if (!own || !page || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const beside = Math.max(0, Math.floor((page.clientWidth - own.clientWidth) / 2))
      setRoom(beside)
      setNarrow(beside < HANG)
    })
    observer.observe(page)
    return () => observer.disconnect()
  }, [])
  return (
    // (one box, so the sections' gap is not counted twice; `contents` lets the bar stick over all of them)
    <div className="contents">
      <div ref={mark} aria-hidden className="relative -top-[23px] -mb-[21px] h-px" />
      <div data-stuck={stuck || undefined} data-narrow={narrow || undefined} style={{ '--beside': `${room}px` } as CSSProperties} className="pointer-events-none sticky top-0 z-30 -my-[34px] py-[26px]">
        {/* (36px above it and 24px below: the margins, and the mark's, take back the padding, which is where the stuck panels hang; no clicks on it) */}
        <div className="pointer-events-auto">{children}</div>
      </div>
    </div>
  )
}

/** A section's cards: one row that scrolls sideways, or (`wrap`) as many rows as they need */
function Strip({ wrap = false, children }: { wrap?: boolean; children: ReactNode }) {
  return <div className={`-mx-2 flex px-2 pt-3 pb-2 ${wrap ? 'flex-wrap content-start gap-2' : 'snap-x gap-lg overflow-x-auto'}`}>{children}</div>
}

/** A starter's card: its resource's look, from the starter's values; its ⋯ has only Delete (it is not on the server: it just goes) */
function StarterCard({ starter, onOpen, onDelete }: { starter: Starter; onOpen: () => void; onDelete: () => void }) {
  const resource = resourceByName(starter.resource)!
  const [item] = useState(() => starterItem(starter))
  return <ResourceCard resource={resource} item={item} onOpen={onOpen} menu={[[{ label: 'Delete', icon: DeleteIcon, danger: true, onClick: onDelete }]]} />
}

/** How far a section's box reaches past the page's column at each side: its border (2px) and padding (16px); less where the page has
 *  no room */
const SPREAD = '-mx-3.5 md:-mx-[18px]'

/** A menu without its Add */
const withoutAdd = (groups: TreeMenuGroup[]) => groups.map((g) => g.filter((i) => i.label !== 'Add')).filter((g) => g.length > 0)

/** A row: an object dropped on it (not on a card) goes at its end, into its project (the Orphans row: out of its project) */
function RowSection({
  id,
  title,
  place,
  plain,
  order,
  dragged,
  target: dropHere,
  className = '',
  children,
}: {
  id: string
  title: string
  place: PlaceTarget
  plain?: boolean
  /** A section that can be moved (useSectionOrder): its id there */
  order?: string
  /** It is being dragged */
  dragged?: boolean
  /** The dragged section would take its place */
  target?: boolean
  className?: string
  children: ReactNode
}) {
  const { setNodeRef } = useDroppable({ id: `dash-row:${id}`, data: placeDropData(place) })
  const { target } = useObjectDrop()
  const over = target?.zone === PLACE_ZONE && (target.value as unknown as PlaceValue).mark === `row:${id}`
  return (
    <section
      ref={setNodeRef}
      data-dash-block={id}
      data-order={order}
      aria-label={title}
      // Its box: a faint black shade and a border a little darker, one art pixel thick, a shadow of one more under it (`plain`: none of
      // them, the same room). The list of sections reaches this far past the page's column (SPREAD), so what is in them lines up with it
      className={`group/block relative flex min-w-0 flex-col rounded-(--btn-radius) border-2 px-4 pt-3 pb-2 ${className} ${dragged ? 'opacity-50' : ''} ${plain ? 'border-transparent' : 'pixel-box border-transparent'} outline-2 outline-offset-4 transition-[opacity,outline-color] ${over || dropHere ? 'bg-drop/10 outline-drop/55' : 'outline-transparent'}`}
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
