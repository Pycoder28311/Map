import { parentFilter } from '../../../lib/resource/parent'
import { PAGE_SIZE_DEFAULT } from '@map/shared/page-size'
import { useState } from 'react'
import { ExpandIcon } from '../../../components/ui/icons/icons'
import Button from '../../../components/ui/buttons/Button'
import BarPopover from '../../../components/ui/overlays/BarPopover'
import { useResourceList, useResourceLists } from '../../../lib/resource/hooks'
import { RESOURCES } from '../../../resources/registry'
import type { AnyResource } from '../../../resources/types'
import { CHILDREN, ROOTS } from '../../dashboard/childResources'
import { groupByParent, groupByRoot, parentChain, type Entry } from '../../dashboard/tree'
import { useWorkspace } from '../../workspace/useWorkspace'
import Loading from '../../../components/ui/loading/Loading'

type Item = Entry['item']
/** An item of a folder was picked: it opens in this pane */
type Open = (resource: AnyResource, item: Item) => void

const keyOf = (entry: Entry) => `${entry.resource.name}:${entry.item.id}`
/** The resources that other items can be inside of, besides the projects (the folders) */
const FOLDERS = CHILDREN.filter((r) => RESOURCES.some((o) => o.parents?.some((p) => p.resource === r.name)))

/**
 * Every folder of the article's project (the subfolders too), each a button that opens what is inside it. The lists are the ones the
 * Dashboard and the sidebar hold (one store entry each): a folder's items are taken from them when they hold everything, else read once
 * when the folder is opened (and kept for the next time). Nothing shows for an article that is not in a project.
 */
export default function ProjectFolders({ resource, item }: { resource: AnyResource; item: Item }) {
  const roots = useResourceLists(ROOTS, { limit: PAGE_SIZE_DEFAULT })
  const kids = useResourceLists(CHILDREN, { limit: PAGE_SIZE_DEFAULT })
  const workspace = useWorkspace()
  const [openKey, setOpenKey] = useState<string | null>(null)

  const entries = [...roots.lists, ...kids.lists].flatMap(({ resource: r, items }) => items.map((i) => ({ resource: r, item: i }) as Entry))
  const self: Entry = { resource, item }
  const chain = parentChain(entries, self)
  const project = chain[0]
  if (!project || !ROOTS.includes(project.resource)) return null

  const inProject = groupByRoot(entries, [{ resource: project.resource, items: [project.item] }]).byRoot.get(keyOf(project)) ?? []
  const folders = inProject.filter((e) => FOLDERS.includes(e.resource))
  if (folders.length === 0) return null
  const held = groupByParent(entries)
  const complete = kids.ready && !kids.hasMore

  return (
    <nav aria-label="Folders of the project" className="article-path flex min-w-0 flex-wrap items-center gap-y-1">
      {folders.map((folder, index) => {
        const key = keyOf(folder)
        const open = openKey === key
        return (
          <div key={key} className="article-path-step relative" data-open={open || undefined}>
            <BarPopover
              label={`In ${folder.resource.ui.row.title(folder.item)}`}
              open={open}
              onOpenChange={(next) => setOpenKey(next ? key : null)}
              look="article-path-menu"
              trigger={
                <Button
                  variant="underline"
                  icon={folder.resource.ui.icon}
                  aria-expanded={open}
                  className="ui-roomy article-path-btn"
                  onClick={() => setOpenKey(open ? null : key)}
                >
                  {folder.resource.ui.row.title(folder.item)}
                  {/* (the last one of the path: no arrow) */}
                  {index < folders.length - 1 && (
                    <ExpandIcon aria-hidden className={`size-3.5 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none ${open ? '-rotate-180' : ''}`} />
                  )}
                </Button>
              }
            >
              <FolderItems folder={folder} local={complete ? (held.get(key) ?? []) : null}
                onOpen={(target, picked) => {
                  setOpenKey(null)
                  if (target.surfaces.panel) workspace.replace({ type: resource.panelType, id: String(item.id) }, { type: target.panelType, id: String(picked.id) })
                }}
              />
            </BarPopover>
          </div>
        )
      })}
    </nav>
  )
}

/** What is inside a folder: `local` when the held lists have it all, else read from the server (once: the store keeps it) */
function FolderItems({ folder, local, onOpen }: { folder: Entry; local: Entry[] | null; onOpen: Open }) {
  const childResources = CHILDREN.filter((r) => r.parents?.some((p) => p.resource === folder.resource.name))
  const reading = local === null
  return (
    <ul className="flex max-h-80 flex-col overflow-y-auto">
      {childResources.map((r) => (
        <FolderResourceItems key={r.name} folder={folder} resource={r} local={local?.filter((e) => e.resource === r) ?? null} onOpen={onOpen} />
      ))}
      {!reading && local.length === 0 && <li className="px-[18px] py-1.5 text-small text-fg-subtle">Empty</li>}
    </ul>
  )
}

function FolderResourceItems({ folder, resource, local, onOpen }: { folder: Entry; resource: AnyResource; local: Entry[] | null; onOpen: Open }) {
  const type = resource.parents!.find((p) => p.resource === folder.resource.name)!.type
  const read = useResourceList(resource, { filter: parentFilter({ type, id: folder.item.id }), enabled: local === null })
  const items = local ? local.map((e) => e.item) : (read.items as Item[])
  return (
    <>
      {local === null && read.status === 'loading' && <Loading />}
      {items.map((i) => (
        <li key={i.id}>
          <Button variant="underline" icon={resource.ui.icon} onClick={() => onOpen(resource, i)} className="ui-quiet ui-roomy w-full justify-start!">
            {resource.ui.row.title(i)}
          </Button>
        </li>
      ))}
    </>
  )
}
