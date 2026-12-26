import { useState, useId, type CSSProperties, type ReactNode } from 'react'
import { ExpandIcon, AddIcon, EditIcon } from '../../components/ui/icons/icons'
import ExtendMenu, { type ExtendMenuItem } from '../../components/ui/overlays/ExtendMenu'
import { SORT_LABEL, type CardSort, type SortChoice } from './sortByDate'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import TreeMenu from '../../components/ui/tree/TreeMenu'
import type { TreeMenuGroup } from '../../components/ui/tree/types'
import IconOutline from '../../components/ui/icons/IconOutline'
import WoodPanel, { WOOD_VARS } from './cards/WoodPanel'
import ToolGroup from './ToolGroup'
import { FRAME } from './cards/mapFrame'

const SORTS: ExtendMenuItem<SortChoice>[] = [
  ...(Object.keys(SORT_LABEL) as CardSort[]).map((value) => ({ value, label: SORT_LABEL[value] })),
  // the server's order
  { value: 'manual', label: 'Manual order' },
]

type Props = {
  name: string
  /** Before the name (the project arrows) */
  lead?: ReactNode
  /** A section's open / close arrow: it places itself left of the name, faint until the header is hovered */
  toggle?: ReactNode
  /** A section inside a page (a folder, the notes): its name smaller, in the map cards' title font */
  small?: boolean
  /** The ⋯ menu beside the name; none: no ⋯ */
  menu?: TreeMenuGroup[]
  /** Marks the header as something that glides when the cards around it make room (features/drag/glide.ts) */
  reflowId?: string
  /** Renames the row's item in place (a project); none: the name cannot be edited (Orphans) */
  onRename?: (name: string) => void
  sort: SortChoice | null
  onSort: (sort: SortChoice) => void
  /** What the green Add button can make here: one kind is a plain button, several a menu; none, no button */
  create: { kinds: ExtendMenuItem<string>[]; onCreate: (kind: string) => void }
}

/**
 * A header on the Dashboard: a name on its left (a project's or a folder's: on hover, ✎ renames it in place and ⋯ has its menu), Sort by (an Underline button; it
 * extends: ExtendMenu grows to show its options) and a green "Add +" on the right that makes an item there (a menu of kinds, popping up under it)
 */
export default function RowHeader({ name, lead, toggle, small, menu, reflowId, onRename, sort, onSort, create }: Props) {
  const title = small ? 'font-(family-name:--font-pixel) text-[24px] leading-6 font-medium [text-shadow:0_2.5px_0_#000]' : 'text-[36px] font-medium tracking-wide [text-shadow:2px_2px_0_#000]'
  const [only] = create.kinds
  const outlineId = `${useId()}outline`
  const [editing, setEditing] = useState(false)
  // The project's header, once stuck: its name and each of its buttons a block of wood, Sort by and Add a panel apart (styles/woodHeader.css)
  const Part = small ? Bare : WoodPanel
  const Tools = small ? SectionTools : ProjectTools
  // (stuck, Sort by and Add move a little away)
  const APART = 'transition-[left] duration-300 ease-out motion-reduce:transition-none'
  return (
    <div data-reflow={reflowId} className={`group/section flex justify-between gap-3 ${small ? 'items-center' : 'items-stretch'}`}>
      <div
        className={`group/name relative flex min-w-0 items-center ${small ? '' : `wood-row -ms-[90px] px-3 in-data-narrow:ms-0`}`}
        style={small ? undefined : ({ ...WOOD_VARS, color: FRAME.paperLight } as CSSProperties)}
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
              <h2 className={`min-w-0 truncate ${title}`}>{name}</h2>
            </span>
            {/* On the name's right: ✎ renames it in place, ⋯ has its menu. A project's are always there, in one box; a section's on hover */}
            {(onRename || menu) && (
              <Tools>
                {onRename && (
                  <IconButton
                    icon={EditIcon}
                    label={`Rename ${name}`}
                    bigIcon
                    onClick={() => setEditing(true)}
                    className={`ui-title-tool shrink-0 ${small ? 'opacity-0 group-hover/name:opacity-100 focus-visible:opacity-100' : ''}`}
                  />
                )}
                {menu && (
                  <span className={`shrink-0 ${small ? 'opacity-0 group-hover/name:opacity-100 focus-within:opacity-100 has-[:popover-open]:opacity-100' : ''}`}>
                    <TreeMenu label={`More for ${name}`} groups={menu} />
                  </span>
                )}
              </Tools>
            )}
          </>
        )}
      </div>
      <Part className={`shrink-0 ${small ? '' : `wood-side px-3 ${APART} left-0 in-data-stuck:left-3`}`}>
        <div className="ui-plain-font flex shrink-0 items-center gap-6" style={{ '--icon-outline': `url(#${outlineId})` } as CSSProperties}>
          <IconOutline id={outlineId} />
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
          {create.kinds.length === 1 && (
            <Button iconRight={AddIcon} onClick={() => create.onCreate(only.value)}>
              {only.label}
            </Button>
          )}
          {create.kinds.length > 1 && (
            <ExtendMenu
              variant="create"
              label={`Add to ${name}`}
              items={create.kinds}
              onSelect={create.onCreate}
            >
              Add
            </ExtendMenu>
          )}
        </div>
      </Part>
    </div>
  )
}

/** A section's header has no panel: just a box */
function Bare({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>
}

function ProjectTools({ children }: { children: ReactNode }) {
  return (
    <span className="wood-after ms-3 flex">
      <ToolGroup>{children}</ToolGroup>
    </span>
  )
}

function SectionTools({ children }: { children: ReactNode }) {
  return <span className="ms-2 flex shrink-0 items-center">{children}</span>
}
