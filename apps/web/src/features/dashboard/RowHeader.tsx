import { useState, useId, type CSSProperties } from 'react'
import { ExpandIcon, AddIcon, EditIcon, MoreIcon } from '../../components/ui/icons/icons'
import ExtendMenu, { type ExtendMenuItem } from '../../components/ui/overlays/ExtendMenu'
import { SORT_LABEL, type CardSort } from './sortByDate'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import IconOutline from '../../components/ui/icons/IconOutline'

type SortChoice = CardSort | 'manual'
const SORTS: ExtendMenuItem<SortChoice>[] = (Object.keys(SORT_LABEL) as CardSort[]).map((value) => ({ value, label: SORT_LABEL[value] }))
// While a sort is on, its button shows it (and leaves it out of its options); this one goes back to the server's order
const MANUAL: ExtendMenuItem<SortChoice> = { value: 'manual', label: 'Manual order' }

type Props = {
  name: string
  /** Marks the header as something that glides when the cards around it make room (features/drag/glide.ts) */
  reflowId?: string
  /** Renames the row's item in place (a project); none: the name cannot be edited (Orphans) */
  onRename?: (name: string) => void
  /** A click on the name opens the row's item (a project) */
  onOpen?: () => void
  sort: CardSort | null
  onSort: (sort: CardSort | null) => void
  /** The Sort button always says "Sort by" (the Orphans row), instead of the sort that is on */
  sortByLabel?: boolean
  /** What the green Add button can make here: one kind is a plain button, several a menu; none, no button */
  create: { kinds: ExtendMenuItem<string>[]; onCreate: (kind: string) => void }
}

/**
 * A Dashboard row's header: its name on the left (a project's opens it on a click; the ✎ on its right, on hover, renames it in place), Sort by (an Underline button; it extends:
 * ExtendMenu grows to show its options) and a green "Add +" on the right that makes an item in the row (a menu of kinds, popping up under it), as big as a
 * sidebar row.
 */
export default function RowHeader({ name, reflowId, onRename, onOpen, sort, onSort, sortByLabel, create }: Props) {
  const [only] = create.kinds
  const outlineId = `${useId()}outline`
  const [editing, setEditing] = useState(false)
  return (
    <div data-reflow={reflowId} className="flex items-center justify-between gap-3">
      <div className="group/name flex min-w-0 items-center">
        {editing && onRename ? (
          <input
            defaultValue={name}
            aria-label="Project name"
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
            className="min-w-0 flex-1 rounded-(--corner-sm) bg-transparent text-[36px] font-medium tracking-wide [text-shadow:2px_2px_0_#000] outline-2 outline-accent [field-sizing:content]"
          />
        ) : (
          <>
            {onOpen ? (
              <button type="button" onClick={onOpen} title={`Open ${name}`} className="min-w-0 cursor-pointer truncate rounded-(--corner-sm) text-start text-[36px] font-medium tracking-wide [text-shadow:2px_2px_0_#000] focus-visible:outline-2 focus-visible:outline-accent">
                {name}
              </button>
            ) : (
              <h2 className="min-w-0 truncate text-[36px] font-medium tracking-wide [text-shadow:2px_2px_0_#000]">{name}</h2>
            )}
            {/* On the name's right, on hover: ✎ renames it in place; ⋯ has no menu yet */}
            {onRename && (
              <>
                <IconButton
                  icon={EditIcon}
                  label={`Rename ${name}`}
                  bigIcon
                  onClick={() => setEditing(true)}
                  className="ui-title-tool ms-2 shrink-0 opacity-0 group-hover/name:opacity-100 focus-visible:opacity-100"
                />
                <IconButton
                  icon={MoreIcon}
                  label={`More for ${name}`}
                  bigIcon
                  className="ui-title-tool shrink-0 opacity-0 group-hover/name:opacity-100 focus-visible:opacity-100"
                />
              </>
            )}
          </>
        )}
      </div>
      <div className="ui-plain-font flex shrink-0 items-center gap-lg" style={{ '--icon-outline': `url(#${outlineId})` } as CSSProperties}>
        <IconOutline id={outlineId} />
        <ExtendMenu
          variant="underline"
          label={`Sort ${name}`}
          items={sort ? [...SORTS, MANUAL] : SORTS}
          value={sort}
          onSelect={(next) => onSort(next === 'manual' ? null : next)}
        >
          {sort && !sortByLabel ? SORT_LABEL[sort] : 'Sort by'}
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
            iconPosition="right"
          >
            Add
          </ExtendMenu>
        )}
      </div>
    </div>
  )
}
