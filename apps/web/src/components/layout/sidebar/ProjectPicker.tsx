import { useCallback, useRef, type ToggleEvent } from 'react'
import { useSelectedProject } from '../../../features/projects/selectedProject'
import { authClient } from '../../../lib/auth-client'
import { useResourceList } from '../../../lib/resource/hooks'
import type { AnyResource } from '../../../resources/types'
import Button from '../../ui/buttons/Button'
import { AddIcon } from '../../ui/icons/icons'
import { DROP_MENU } from '../../ui/rowStyles'
import { SIDEBAR_GOLD } from './goldIcon'

/** Between the arrow and the menu, and the least between the menu and the window's edges (px) */
const GAP = 4
const EDGE = 8

/**
 * The Projects label's dropdown (a popover, opened by the arrow whose popoverTarget is `id`): the user's projects, floating under the
 * arrow. The chosen one is the Dashboard's, and its objects are the section's rows; under them, New project
 */
export default function ProjectPicker({ id, resource, onOpenChange, onCreate }: { id: string; resource: AnyResource; onOpenChange: (open: boolean) => void; onCreate: () => void }) {
  const menuRef = useRef<HTMLDivElement>(null)
  const list = useResourceList(resource)
  const { data: session } = authClient.useSession()
  const [selectedKey, select] = useSelectedProject(session?.user.id)
  const items = list.items as (Record<string, unknown> & { id: string })[]
  const selected = items.find((i) => `${resource.name}:${i.id}` === selectedKey) ?? items[0]

  const place = (e: ToggleEvent<HTMLDivElement>) => {
    const menu = e.currentTarget
    // Under the arrow, whichever opened it: the last of its buttons (the title comes before it)
    const trigger = [...document.querySelectorAll(`[popovertarget="${CSS.escape(id)}"]`)].at(-1)
    if (e.newState !== 'open' || !trigger) return
    const rect = trigger.getBoundingClientRect()
    menu.style.left = `${rect.left}px`
    menu.style.top = `${rect.bottom + GAP}px`
    // Its right edge under the arrow's, and up where the window ends (its size is known only once it shows: before that frame is drawn)
    requestAnimationFrame(() => {
      menu.style.left = `${Math.max(EDGE, rect.right - menu.offsetWidth)}px`
      menu.style.top = `${Math.max(EDGE, Math.min(rect.bottom + GAP, window.innerHeight - EDGE - menu.offsetHeight))}px`
    })
  }
  // The arrow moves from above it: gone. Only a scroll of what holds the arrow moves it (not the Dashboard's, nor the menu's own list)
  const close = useCallback(
    (e: Event) => {
      const trigger = document.querySelector(`[popovertarget="${CSS.escape(id)}"]`)
      if (e.type === 'scroll' && !(trigger && e.target instanceof Node && e.target.contains(trigger))) return
      menuRef.current?.hidePopover()
    },
    [id],
  )
  const watch = (e: ToggleEvent<HTMLDivElement>) => {
    const open = e.newState === 'open'
    onOpenChange(open)
    if (open) {
      window.addEventListener('scroll', close, { capture: true })
      window.addEventListener('resize', close)
    } else {
      window.removeEventListener('scroll', close, { capture: true })
      window.removeEventListener('resize', close)
    }
  }

  return (
    <div ref={menuRef} id={id} popover="auto" role="menu" aria-label="Choose a project" onBeforeToggle={place} onToggle={watch} className={`${DROP_MENU} max-w-[20rem] min-w-[10rem]`}>
      <div className="ui-drop-list max-h-[60vh] overflow-y-auto">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitemradio"
            aria-checked={item === selected}
            onClick={() => {
              select(`${resource.name}:${item.id}`)
              menuRef.current?.hidePopover()
            }}
            className={`ui-drop-item ${item === selected ? SIDEBAR_GOLD : ''}`}
          >
            <resource.ui.icon aria-hidden />
            <span className="min-w-0 truncate">{resource.ui.row.title(item)}</span>
          </button>
        ))}
        {list.hasMore && (
          <Button variant="underline" onClick={list.loadMore} className="mx-4 self-start">
            Load more
          </Button>
        )}
        {items.length > 0 && <div className="ui-drop-line" />}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            menuRef.current?.hidePopover()
            onCreate()
          }}
          className="ui-drop-item"
        >
          <AddIcon aria-hidden />
          New {resource.ui.label.toLowerCase()}
        </button>
      </div>
    </div>
  )
}
