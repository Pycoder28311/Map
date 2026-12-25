import { PAGE_SIZE_DEFAULT } from '@map/shared/page-size'
import { useMemo, useState, type ReactNode } from 'react'
import ResourceModal from '../../components/ui/resource/ResourceModal'
import { authClient } from '../../lib/auth-client'
import { compareEntries } from '../../lib/resource/reorder'
import { useResourceLists } from '../../lib/resource/hooks'
import type { AnyResource } from '../../resources/types'
import { CARD_SIZE, cardOf } from '../dashboard/cards/cardStyles'
import { FOLDER_TILES } from '../dashboard/cards/FolderFace'
import { CHILDREN } from '../dashboard/childResources'
import FolderModal from '../dashboard/FolderModal'
import ItemCard from '../dashboard/ItemCard'
import { groupByParent, groupByRoot, type Entry } from '../dashboard/tree'
import { useOpenLayout } from '../objects/ListRows'
import { useRecent } from '../recent/recentStore'
import { single } from '../workspace/layout'
import FolderBanner from './FolderBanner'

type Item = Record<string, unknown> & { id: string; createdAt?: string }

/** How many cards the one-row sections show */
const ROW_LIMIT = 8

/**
 * A project's page (a first layout, its look to come): its title on a folder banner at the top (FolderBanner); then three sections of cards, the
 * Dashboard's own (ItemCard):
 * - Recent: what of this project the user opened lately (Recent History, newest first), one row
 * - Maps: one row (a map has no project yet: none until it can have one)
 * - Articles & folders: what is directly in the project, every card (they wrap onto more rows)
 * Notes have their own section in the sidebar and are not shown here. The lists are the Dashboard's (one request each, shared).
 */
export default function ProjectPage({ resource, item }: { resource: AnyResource; item: Item }) {
  const open = useOpenLayout()
  const { data: session } = authClient.useSession()
  const recent = useRecent(session?.user.id)
  const kids = useResourceLists(CHILDREN, { limit: PAGE_SIZE_DEFAULT })
  const [editing, setEditing] = useState<{ resource: AnyResource; id: string } | null>(null)
  const [folder, setFolder] = useState<{ resource: AnyResource; id: string } | null>(null)

  const entries = useMemo(() => kids.lists.flatMap(({ resource: r, items }) => items.map((i) => ({ resource: r, item: i }) as Entry)), [kids.lists])
  const projectKey = `${resource.name}:${item.id}`
  // What is in the project, at any depth (in its folders too), and what is directly in it
  const inProject = useMemo(() => groupByRoot(entries, [{ resource, items: [item] }]).byRoot.get(projectKey) ?? [], [entries, resource, item, projectKey])
  const byParent = useMemo(() => groupByParent(entries), [entries])
  const direct = (byParent.get(projectKey) ?? []).filter((e) => !e.resource.surfaces.sidebar).sort(compareEntries)
  const contentsOf = (entry: Entry) => [...(byParent.get(`${entry.resource.name}:${entry.item.id}`) ?? [])].sort(compareEntries)

  // Recent: the project's items among the recently opened single panels, in that order
  const recentEntries = useMemo(() => {
    const byKey = new Map(inProject.filter((e) => !e.resource.surfaces.sidebar).map((e) => [`${e.resource.panelType}:${e.item.id}`, e]))
    return recent.flatMap((r) => (r.kind === 'panels' && r.panels.length === 1 && byKey.has(r.panels[0]) ? [byKey.get(r.panels[0])!] : [])).slice(0, ROW_LIMIT)
  }, [recent, inProject])
  const maps = direct.filter((e) => e.resource.ui.card === 'map')
  const articlesAndFolders = direct.filter((e) => e.resource.ui.card !== 'map')

  const openItem = (r: AnyResource, id: string) => {
    if (r.customPanel) open(single({ type: r.panelType, id }))
    else if (r.ui.card === 'folder') setFolder({ resource: r, id })
    else setEditing({ resource: r, id })
  }
  const card = (entry: Entry) => (
    <div key={`${entry.resource.name}:${entry.item.id}`} className="shrink-0">
      <ItemCard resource={entry.resource} item={entry.item as Item} contents={contentsOf(entry).slice(0, FOLDER_TILES)} onOpen={() => openItem(entry.resource, String(entry.item.id))} />
    </div>
  )
  const openedFolder = folder && kids.lists.find((l) => l.resource === folder.resource)?.items.find((i) => String(i.id) === folder.id)

  return (
    <div className="relative mx-auto flex max-w-[65rem] flex-col gap-12 px-4 pt-8 pb-24">
      <FolderBanner title={resource.ui.row.title(item)} />

      <Section title="Recent">
        <Row empty={!kids.ready ? 'Loading…' : recentEntries.length === 0 ? 'Nothing opened here yet' : null}>{recentEntries.map(card)}</Row>
      </Section>

      <Section title="Maps">
        <Row empty={!kids.ready ? 'Loading…' : maps.length === 0 ? 'No maps in this project' : null}>{maps.map(card)}</Row>
      </Section>

      <Section title="Articles & folders">
        {/* Every card: they wrap onto as many rows as they need */}
        <div className="flex flex-wrap gap-lg pt-4 pb-4">
          {!kids.ready ? <Placeholder>Loading…</Placeholder> : articlesAndFolders.length === 0 ? <Placeholder>Nothing in this project yet</Placeholder> : articlesAndFolders.map(card)}
        </div>
      </Section>

      {kids.hasMore && (
        // Lists not read to their end: what is further in them may be in this project
        <p className="text-small text-fg-muted">Some items may not be shown yet.</p>
      )}
      {folder && openedFolder && (
        <FolderModal
          resource={folder.resource}
          item={openedFolder as Item}
          entries={contentsOf({ resource: folder.resource, item: openedFolder as Item })}
          contentsOf={(entry) => contentsOf(entry).slice(0, FOLDER_TILES)}
          onOpen={(entry) => openItem(entry.resource, String(entry.item.id))}
          onClose={() => setFolder(null)}
        />
      )}
      {editing && <ResourceModal resource={editing.resource} itemId={editing.id} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** A section: its name (as the Dashboard's rows'), then its cards */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    // The title as a Dashboard row's (RowHeader), its cards as far under it
    <section aria-label={title} className="flex flex-col">
      <h2 className="text-[36px] font-medium tracking-wide [text-shadow:2px_2px_0_#000]">{title}</h2>
      {children}
    </section>
  )
}

/** One row of cards that scrolls sideways (as a Dashboard row), or a dashed placeholder saying why it is empty */
function Row({ empty, children }: { empty: string | null; children: ReactNode }) {
  return <div className="-mx-2 flex min-h-[17rem] snap-x gap-lg overflow-x-auto px-2 pt-4 pb-4">{empty ? <Placeholder>{empty}</Placeholder> : children}</div>
}

function Placeholder({ children }: { children: ReactNode }) {
  return <p className={`${cardOf(CARD_SIZE)} items-center justify-center border border-dashed border-line-strong text-body text-fg-subtle shadow-none ring-0`}>{children}</p>
}
