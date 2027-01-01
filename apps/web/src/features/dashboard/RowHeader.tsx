import { useState, useId, type CSSProperties, type ReactNode } from 'react'
import { ExpandIcon, AddIcon, EditIcon, PixelMoreIcon } from '../../components/ui/icons/icons'
import ExtendMenu, { type ExtendMenuItem } from '../../components/ui/overlays/ExtendMenu'
import { SORT_LABEL, type CardSort, type SortChoice } from './sortByDate'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import TreeMenu from '../../components/ui/tree/TreeMenu'
import type { TreeMenuGroup } from '../../components/ui/tree/types'
import IconOutline from '../../components/ui/icons/IconOutline'
import { HEADER_WOOD_VARS } from './cards/WoodPanel'
import { FRAME } from './cards/mapFrame'
import ToolGroup from './ToolGroup'

const SORTS: ExtendMenuItem<SortChoice>[] = [
  ...(Object.keys(SORT_LABEL) as CardSort[]).map((value) => ({ value, label: SORT_LABEL[value] })),
  // the server's order
  { value: 'manual', label: 'Manual order' },
]

type Props = {
  name: string
  /** Before the name (the project arrows) */
  lead?: ReactNode
  /** A section's handle (or open / close arrow): it places itself left of the name, faint until the header is hovered */
  toggle?: ReactNode
  /** A section inside a page (a folder, the notes): its name smaller, in the map cards' title font */
  small?: boolean
  /** The ⋯ menu beside the name; none: no ⋯ */
  menu?: TreeMenuGroup[]
  /** Marks the header as something that glides when the cards around it make room (features/drag/glide.ts) */
  reflowId?: string
  /** Renames the row's item in place (a project); none: the name cannot be edited */
  onRename?: (name: string) => void
  /** Sort by: how the section's cards are sorted; with `aside` there is none */
  sort?: SortChoice | null
  onSort?: (sort: SortChoice) => void
  /** Before the Add button (the project's header: the sections' layout) */
  aside?: ReactNode
  /** What can be made here. A section: an Underline button for each kind. A project: the green New button (one kind a plain button, several a menu) */
  /** `menu`: a section's kinds in one menu instead of a button each: its button's word */
  create: { kinds: ExtendMenuItem<string>[]; menu?: string; onCreate: (kind: string) => void }
}

/**
 * A header on the Dashboard: a name on its left (a project's or a folder's: on hover, ✎ renames it in place and ⋯ has its menu), Sort by (an Underline button; it
 * extends: ExtendMenu grows to show its options) and a green "New +" on the right that makes an item there (a menu of kinds, popping up under it)
 */
export default function RowHeader({ name, lead, toggle, small, menu, reflowId, onRename, sort = null, onSort, aside, create }: Props) {
  const title = small ? 'font-heading text-[28px] leading-7 font-extrabold [text-shadow:0_2.5px_0_#000]' : 'font-heading text-[32px] leading-8 font-extrabold [text-shadow:0_2.5px_0_#000]'
  const [only] = create.kinds
  const outlineId = `${useId()}outline`
  const [editing, setEditing] = useState(false)
  // The project's header, once stuck: its name and each of its buttons a block of wood, the tools apart from the name (styles/woodHeader.css)
  const Tools = small ? SectionTools : ProjectTools
  // A project's Rename is in its ⋯, first; a section keeps its ✎ (later than the click: the closing menu takes the focus back, which
  // would end the name being typed at once)
  const inMenu = !small && onRename !== undefined && menu !== undefined
  const groups = inMenu ? [[{ label: 'Rename', icon: EditIcon, onClick: () => void window.setTimeout(() => setEditing(true), 60) }, ...menu[0]], ...menu.slice(1)] : menu
  // (stuck, Sort by and Add move 40px away, never past the page's edge)
  const APART = 'transition-[left] duration-300 ease-out motion-reduce:transition-none'
  return (
    <div data-reflow={reflowId} className={`group/section flex justify-between gap-3 ${small ? 'items-center' : 'items-stretch'}`}>
      <div
        className={`group/name relative flex min-w-0 items-center ${small ? '' : `wood-row -ms-[78px] in-data-narrow:-ms-3.5 md:in-data-narrow:-ms-[18px]`}`}
        style={small ? undefined : ({ ...HEADER_WOOD_VARS, color: FRAME.paperLight } as CSSProperties)}
      >
        {toggle}
        {lead}
        {editing && onRename ? (
          <input
            defaultValue={name}
            aria-label="Name"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                e.currentTarget.value = name
                e.currentTarget.blur()
              }
            }}
            onBlur={(e) => {
              const next = e.currentTarget.value.trim()
              if (next && next !== name) onRename(next)
              setEditing(false)
            }}
            className={`min-w-0 flex-1 rounded-(--corner-sm) bg-transparent ${title} outline-2 outline-accent [field-sizing:content]`}
          />
        ) : (
          <>
            <span className={small ? 'flex min-w-0' : 'wood-tile wood-title flex min-w-0 items-center'}>
              <h2 className={`min-w-0 truncate ${small ? '' : 'text-white'} ${title}`}>{name}</h2>
            </span>
            {/* On the name's right: ⋯ has its menu (a project's, always there), and a section has ✎ too, which renames it in place (both on hover) */}
            {(onRename || menu) && (
              <Tools>
                {onRename && !inMenu && (
                  <IconButton
                    icon={EditIcon}
                    label={`Rename ${name}`}
                    bigIcon
                    onClick={() => setEditing(true)}
                    className={`ui-title-tool dash-icon shrink-0 ${small ? 'opacity-0 transition-opacity duration-200 group-hover/block:opacity-100 focus-visible:opacity-100' : ''}`}
                  />
                )}
                {groups && (
                  <span
                    className={`shrink-0 ${
                      small
                        ? 'opacity-0 transition-opacity duration-200 group-hover/block:opacity-100 focus-within:opacity-100 has-[:popover-open]:opacity-100 [@media(hover:none)]:opacity-100'
                        : // (a project's: while the pointer is on its header; stuck, its wooden square always has it)
                          'transition-opacity duration-200 in-data-stuck:opacity-100! [@media(hover:hover)]:opacity-0 group-hover/section:opacity-100 focus-within:opacity-100 has-[:popover-open]:opacity-100'
                    }`}
                  >
                    <TreeMenu label={`More for ${name}`} groups={groups} icon={PixelMoreIcon} drop />
                  </span>
                )}
              </Tools>
            )}
          </>
        )}
      </div>
      <div
        style={small ? undefined : ({ ...HEADER_WOOD_VARS, color: FRAME.paperLight } as CSSProperties)}
        className={`${small ? 'min-w-0' : `relative shrink-0 wood-side -me-3.5 pl-3 md:-me-[18px] ${APART} left-0 in-data-stuck:left-[max(0px,min(40px,calc(var(--beside)-22px)))]`}`}>
        <div className={`ui-plain-font flex items-center ${small ? 'ui-heading-font -me-0.5 flex-wrap justify-end gap-x-1' : 'shrink-0 gap-1'}`} style={{ '--icon-outline': `url(#${outlineId})` } as CSSProperties}>
          <IconOutline id={outlineId} />
          {aside}
          {onSort && (
            <ExtendMenu
              variant="underline"
              label={`Sort ${name}`}
              items={SORTS}
              value={sort}
              onSelect={onSort}
            >
              {sort && sort !== 'manual' ? SORT_LABEL[sort] : 'Sort by'}
              <ExpandIcon aria-hidden className="ui-extend-flip size-4" />
            </ExtendMenu>
          )}
          {small && create.menu && (
            <ExtendMenu variant="quiet" label={`New in ${name}`} items={create.kinds} onSelect={create.onCreate}>
              {create.menu}
            </ExtendMenu>
          )}
          {small &&
            !create.menu &&
            create.kinds.map((kind) => (
              <Button key={kind.value} variant="underline" className="ui-quiet ui-roomy" iconRight={AddIcon} onClick={() => create.onCreate(kind.value)}>
                {kind.label}
              </Button>
            ))}
          {!small && (
            <span className="wood-tile wood-add flex items-center justify-center">
              {create.kinds.length === 1 && (
                <Button iconRight={AddIcon} onClick={() => create.onCreate(only.value)}>
                  {only.label}
                </Button>
              )}
              {create.kinds.length > 1 && (
                <ExtendMenu
                  variant="create"
                  label={`New in ${name}`}
                  items={create.kinds}
                  onSelect={create.onCreate}
                >
                  New
                </ExtendMenu>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function ProjectTools({ children }: { children: ReactNode }) {
  return (
    <span className="wood-after dash-tools ms-3 flex">
      <ToolGroup>{children}</ToolGroup>
    </span>
  )
}

function SectionTools({ children }: { children: ReactNode }) {
  return <span className="dash-tools ms-2 flex shrink-0 items-center gap-1">{children}</span>
}
