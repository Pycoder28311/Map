import { PIXEL } from '../../styles/pixelUnit'
import type { Infobox, InfoRow } from '@map/shared'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { createPortal } from 'react-dom'
import { Fragment, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import {
  AlignJustifyIcon,
  AlignLeftIcon,
  MoveDownIcon,
  MoveUpIcon,
  DateIcon,
  DateRangeIcon,
  MoreIcon,
  DragHandleIcon,
  ImageIcon,
  AddImageIcon,
  LinkIcon,
  BulletListIcon,
  NumberedListIcon,
  PointIcon,
  AddIcon,
  DeleteIcon,
  CloseIcon,
} from '../../components/ui/icons/icons'
import Button from '../../components/ui/buttons/Button'
import IconButton from '../../components/ui/buttons/IconButton'
import TextAreaField from '../../components/ui/fields/TextAreaField'
import type { PlainIcon } from '../../components/ui/icons/IconSlot'
import SideMenu from '../../components/ui/overlays/SideMenu'
import IconMenu from '../../components/ui/tree/IconMenu'
import { BackgroundPointerSensor, followPointer, startsOnBackground, swallowClickAfterDrag } from '../../lib/dnd'
import { ICON_SHOW } from '../../components/ui/tree/treeIconStyles'
import {
  changeKind,
  emptyRow,
  exampleRow,
  insertRow,
  moveRow,
  moveRowOver,
  normalizeAddress,
  normalizeDegree,
  removeRow,
  typeOf,
  updateRow,
  type RowType,
} from './infoRows'
import { useLoading } from '../../components/ui/loading/Loading'

/** Every kind of row the box can hold, in the order Add info offers them */
const TYPES: { value: RowType; label: string; icon: PlainIcon }[] = [
  { value: 'value', label: 'Info and value', icon: AlignLeftIcon },
  { value: 'date', label: 'Date', icon: DateIcon },
  { value: 'period', label: 'Period', icon: DateRangeIcon },
  { value: 'link', label: 'Link', icon: LinkIcon },
  { value: 'list', label: 'Numbered list', icon: NumberedListIcon },
  { value: 'bullets', label: 'Bulleted list', icon: BulletListIcon },
  { value: 'text', label: 'Description', icon: AlignJustifyIcon },
  { value: 'image', label: 'Picture', icon: ImageIcon },
  { value: 'coordinates', label: 'Coordinates', icon: PointIcon },
]

/** The form's own buttons (Add date, Add info), and the rest of the kinds, which Add other lists */
const QUICK: { type: RowType; label: string; icon: PlainIcon }[] = [
  { type: 'date', label: 'Add date', icon: DateIcon },
  { type: 'value', label: 'Add info', icon: AlignLeftIcon },
]
const OTHER = TYPES.filter((t) => !QUICK.some((q) => q.type === t.value))

// Full class strings so Tailwind can detect them at build time. The inputs are plain text on the box, a line under each row
const INPUT = 'min-w-0 bg-transparent text-fg outline-none placeholder:text-fg-subtle'
// Each row is a block of its own on the box's background, a gap (with the + in it) between two blocks
const noop = () => {}
/**
 * In the dark theme, the article's box in the neutral grays of Word's dark theme: its rows and picture a step lighter than the box, its buttons' words (Add picture, Add
 * info) muted gold, brighter when hovered, as the title's ribbon (ArticleTitle)
 */
const INFO_DARK =
  'dark:[--color-fill:#333333] dark:[--color-fill-strong:#333333] dark:[--fill:#333333] dark:[--fill-strong:#333333] dark:[&_button]:[--btn-bg:transparent] dark:[&_button]:[--btn-text:#b8975a] dark:[&_button]:[--btn-hover-text:#d9b56a]'
const ROW = 'group/row relative flex flex-col gap-1 rounded-(--corner-sm) bg-fill-strong px-2 py-1.5'

type Props = {
  value: Infobox
  onChange: (next: Infobox) => void
  /** Stores a picture and answers its address */
  onUploadImage: (file: File) => Promise<string>
  onUploadError: (error: unknown) => void
  /** Only shown (a reader's page): nothing in it can be changed, and nothing is offered to add */
  readOnly?: boolean
  /** false: a plain box with ordinary corners, without the article's cracked edge (a point's form) */
  cracked?: boolean
  /** Which side Add info's menu opens on (default: left; the other side when there is no room) */
  menuSide?: 'left' | 'right'
  /** false: in a form, one underlined Add info in place of the Add date / Add info / Add other row (a point's style other than None) */
  addRow?: boolean
}

/**
 * An article's Info box (its `infobox` field): a picture and rows of facts, as an encyclopedia's, each row a block on the box's
 * background with a gap between two blocks: an info and its value, a date, a period, a link, numbered or bulleted lists, a description, more pictures
 * and coordinates. A square + in the gap between two blocks (and under the picture) opens a menu of what to put there; a row's ⋯ changes its type, moves or deletes it;
 * Add info (full width, its menu opens on its left) adds one at the end, and shows a faint example of the option under the pointer. Every change is sent to `onChange`.
 */
export default function InfoBox({ value, onChange, onUploadImage, onUploadError, readOnly = false, cracked = true, menuSide = 'left', addRow = true }: Props) {
  const rows = value.rows
  const setRows = (next: InfoRow[]) => onChange({ ...value, rows: next })
  const [preview, setPreview] = useState<RowType | null>(null)
  // How much taller the preview makes the box (px), measured before it is painted
  const previewRef = useRef<HTMLDivElement>(null)
  const [extra, setExtra] = useState(0)
  useLayoutEffect(() => setExtra(preview ? (previewRef.current?.offsetHeight ?? 0) : 0), [preview])
  // A section is dragged from anywhere on it that is not a field or a button (BackgroundPointerSensor), or from its 6-dot grip
  const add = (type: RowType) => setRows([...rows, emptyRow(type)])
  const sensors = useSensors(useSensor(BackgroundPointerSensor, { activationConstraint: { distance: 6 } }))
  const [dragged, setDragged] = useState<string | null>(null)
  const dragEnd = (e: DragEndEvent) => {
    setDragged(null)
    swallowClickAfterDrag()
    if (e.over) setRows(moveRowOver(rows, String(e.active.id), String(e.over.id)))
  }

  return (
    // The article's box: a thick border round a lighter grey (Frame). While a preview shows it is that much taller, but its
    // place in the text is not: a negative margin takes the extra height back, so the text beside it stays where it is (in a form it
    // does push what is under it down: the description makes room for it)
    // A reader's box is inert: shown as it is, nothing in it reacts
    <div style={{ marginBottom: cracked ? -extra : 0 }} inert={readOnly || undefined}>
      {/* (a point's or an object's form has no box around its sections: they stand on the form itself) */}
      <Frame boxed={cracked}>
        {(!readOnly || value.image) && <Picture image={value.image} onChange={(image) => onChange({ ...value, image })} onUploadImage={onUploadImage} onUploadError={onUploadError} flat={!cracked} />}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={(e: DragStartEvent) => setDragged(String(e.active.id))}
          onDragEnd={dragEnd}
          onDragCancel={() => setDragged(null)}
        >
          {rows.map((row, i) => (
            <Fragment key={row.id}>
              {readOnly ? <div className="h-sm" /> : <Gap onInsert={(type) => setRows(insertRow(rows, i, emptyRow(type)))} />}
              <Draggable id={row.id}>
                {(grip) => (
                  <Row
                    row={row}
                    grip={grip}
                    first={i === 0}
                    last={i === rows.length - 1}
                    onChange={(next) => setRows(updateRow(rows, next))}
                    onMove={(by) => setRows(moveRow(rows, row.id, by))}
                    onRemove={() => setRows(removeRow(rows, row.id))}
                    onUploadImage={onUploadImage}
                    onUploadError={onUploadError}
                  />
                )}
              </Draggable>
            </Fragment>
          ))}
          {/* What follows the pointer: the section's name (on the body: the box's cracked clip and outline would cut and move it) */}
          {createPortal(
            <DragOverlay dropAnimation={null} modifiers={[followPointer]}>
              {dragged && (
                <div className="rounded-(--corner-sm) bg-fill-strong px-2 py-1.5 text-small font-medium shadow-lg">
                  {rows.find((r) => r.id === dragged)?.label || 'Info'}
                </div>
              )}
            </DragOverlay>,
            document.body,
          )}
        </DndContext>
        {/* What the option under the pointer in the Add info menu would look like, faint, as one more section above the button: the box stretches
              to hold it (it is the box's height only, see above) */}
        {preview && (
          <div ref={previewRef} inert aria-hidden className="pointer-events-none flex flex-col pt-sm opacity-50">
            <Row
              row={exampleRow(preview)}
              first
              last
              onChange={noop}
              onMove={noop}
              onRemove={noop}
              onUploadImage={onUploadImage}
              onUploadError={onUploadError}
            />
          </div>
        )}
        {!readOnly && (
          <div className={`mt-2 flex items-center ${cracked || !addRow ? 'justify-center gap-1' : 'w-full gap-sm'}`}>
            {/* The article's page, and a form whose style already gave it its sections: one underlined Add info with every kind */}
            {cracked || !addRow ? (
              <SideMenu label="Add info" side={menuSide} items={TYPES} onSelect={add} onHover={setPreview}>
                Add info
              </SideMenu>
            ) : (
              // A point's or an object's form: the two usual rows each with a button, the rest in a menu (its arrow after the text)
              <>
                {QUICK.map((q) => (
                  <Button variant="underline"
                    key={q.type}
                   
                    size="md"
                   
                   
                    icon={q.icon}
                    className="min-w-0 flex-1"
                    // (no preview while hovered: it would push the buttons down from under the pointer, and back)
                    onClick={() => add(q.type)}
                  >
                    {q.label}
                  </Button>
                ))}
                <SideMenu size="md" className="min-w-0 flex-1" label="Add other" side={menuSide} arrowEnd items={OTHER} onSelect={add} onHover={setPreview}>
                  Add other
                </SideMenu>
              </>
            )}
          </div>
        )}
      </Frame>
    </div>
  )
}

/** The article's box around the sections, or nothing around them: square, a thick border of the article's frame (ArticleBody), a lighter grey than the text's box */
function Frame({ boxed, children }: { boxed: boolean; children: ReactNode }) {
  if (!boxed) return <div className="flex flex-col">{children}</div>
  return (
    <div className={`ui-info-box relative flex flex-col border-4 border-line-strong bg-surface-muted p-base dark:border-[color-mix(in_srgb,var(--brown-paper)_92%,#fff)] dark:bg-[#2b2b2b] ${INFO_DARK}`}>
      {children}
      {CORNERS.map((flip) => (
        <GoldCorner key={flip} flip={flip} />
      ))}
    </div>
  )
}

/** The gold corners' pixel (px) and colours: the brass of the book cards' corners (dashboard/cards/book.ts) */
const CORNER_PX = PIXEL
const GOLD = { face: '#a17b2f', light: '#c3a767', deep: '#5d4413' } as const
/** Which way each corner faces: the top left as drawn, the others mirrored */
const CORNERS = ['', 'x', 'y', 'xy'] as const
/**
 * A gold corner over one of the box's corners, flush with its outer edge: an L three pixels thick and nine long over the border and a little
 * inside it, lit along its outer edges, darker at its inner ends. Drawn for the top left; `flip` mirrors it to the other corners
 */
function GoldCorner({ flip }: { flip: (typeof CORNERS)[number] }) {
  const size = 9 * CORNER_PX
  const right = flip.includes('x')
  const bottom = flip.includes('y')
  return (
    <svg
      aria-hidden
      viewBox="0 0 9 9"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="pointer-events-none absolute z-20"
      style={{
        // a pixel past the border's outer edge (it is outside the padding box): the border's line (4px) meets the arm (6px) in its middle
        [right ? 'right' : 'left']: -5,
        [bottom ? 'bottom' : 'top']: -5,
        transform: `scale(${right ? -1 : 1}, ${bottom ? -1 : 1})`,
      }}
    >
      <rect x={0} y={0} width={9} height={3} fill={GOLD.face} />
      <rect x={0} y={0} width={3} height={9} fill={GOLD.face} />
      <rect x={0} y={0} width={9} height={1} fill={GOLD.light} />
      <rect x={0} y={0} width={1} height={9} fill={GOLD.light} />
      <rect x={8} y={1} width={1} height={2} fill={GOLD.deep} />
      <rect x={1} y={8} width={2} height={1} fill={GOLD.deep} />
    </svg>
  )
}

/** A picture: click or drop one to add it; over it, Replace and Remove. A square */
function Picture({
  image,
  onChange,
  onUploadImage,
  onUploadError,
  flat = false,
}: { image: string | null; onChange: (image: string | null) => void; flat?: boolean } & Pick<Props, 'onUploadImage' | 'onUploadError'>) {
  const picker = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  useLoading(busy)
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await onUploadImage(file))
    } catch (error) {
      onUploadError(error)
    } finally {
      setBusy(false)
    }
  }
  const drop = (e: DragEvent) => {
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
    if (!file) return
    e.preventDefault()
    void upload(file)
  }
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={drop}
      // (flat: half as tall, a point's or an object's form)
      className={`group/picture relative overflow-hidden rounded-(--card-radius) bg-fill-strong ${flat ? 'aspect-[2/1]' : 'aspect-square'}`}
    >
      {image ? (
        <>
          <img src={image} alt="" className="size-full object-cover" />
          <div className="absolute end-1 top-1 flex gap-1 opacity-0 transition-opacity group-hover/picture:opacity-100 group-focus-within/picture:opacity-100">
            <IconButton picture label="Replace picture" disabled={busy} onClick={() => picker.current?.click()}>
              Change
            </IconButton>
            <IconButton picture icon={CloseIcon} label="Remove picture" onClick={() => onChange(null)} />
          </div>
        </>
      ) : (
        <Button variant="underline" icon={AddImageIcon} disabled={busy} onClick={() => picker.current?.click()} className="info-picture-add size-full justify-center">
          {busy ? 'Uploading…' : 'Add picture'}
        </Button>
      )}
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          void upload(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}

/**
 * A section that can be dragged: from anywhere on it that is not a field or a button (a press on one of those is theirs), or from its grip
 * (`data-drag-handle`). Dropped on another section, it takes that one's place. It is also what a dragged section is dropped on: a line shows where.
 */
function Draggable({ id, children }: { id: string; children: (grip: ReactNode) => ReactNode }) {
  const drag = useDraggable({ id })
  const drop = useDroppable({ id })
  const listeners = drag.listeners
  const grip = (
    <span
      data-drag-handle
      aria-hidden
      className="flex size-4 shrink-0 cursor-grab items-center justify-center text-fg-subtle opacity-0 transition-opacity duration-150 group-hover/row:opacity-100"
    >
      <DragHandleIcon className="size-4" />
    </span>
  )
  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node)
        drop.setNodeRef(node)
      }}
      {...listeners}
      onPointerDown={(e) => {
        // The page's own drag (the pane's) would start from this background too: this one is the section's
        if (!startsOnBackground(e.nativeEvent.target, e.currentTarget)) return
        e.stopPropagation()
        listeners?.onPointerDown?.(e)
      }}
      className={`touch-none ${drag.isDragging ? 'opacity-40' : ''} ${drop.isOver && !drag.isDragging ? 'rounded-(--corner-sm) outline-2 outline-accent' : ''}`}
    >
      {children(grip)}
    </div>
  )
}

/**
 * The gap between two blocks (or between the picture and the first one): a small + exactly in its middle, shown while the pointer is on the
 * gap, that opens a menu of what to add there
 */
function Gap({ onInsert }: { onInsert: (type: RowType) => void }) {
  const types = [TYPES.map((t) => ({ label: t.label, icon: t.icon, onClick: () => onInsert(t.value) }))]
  return (
    <div className="group/row relative z-10 flex h-sm items-center justify-center">
      <IconMenu label="Add info here" icon={AddIcon} groups={types} show="hover" small />
    </div>
  )
}

type RowProps = {
  row: InfoRow
  /** The grip that shows while the pointer is on the section, left of its name */
  grip?: ReactNode
  first: boolean
  last: boolean
  onChange: (row: InfoRow) => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
} & Pick<Props, 'onUploadImage' | 'onUploadError'>

function Row({ row, grip, first, last, onChange, onMove, onRemove, onUploadImage, onUploadError }: RowProps) {
  const type = typeOf(row)
  const menu = [
    // A description's Bullets option (its lines show as bullets while it is not edited)
    ...(row.kind === 'text' ? [[{ label: 'Bullets', icon: BulletListIcon, checked: row.bullets, onClick: () => onChange({ ...row, bullets: !row.bullets }) }]] : []),
    TYPES.filter((t) => t.value !== type).map((t) => ({
      label: `As ${t.label.toLowerCase()}`,
      icon: t.icon,
      onClick: () => onChange(changeKind(row, t.value)),
    })),
    [
      ...(first ? [] : [{ label: 'Move up', icon: MoveUpIcon, onClick: () => onMove(-1) }]),
      ...(last ? [] : [{ label: 'Move down', icon: MoveDownIcon, onClick: () => onMove(1) }]),
    ],
    [{ label: 'Delete', icon: DeleteIcon, danger: true, onClick: onRemove }],
  ].filter((group) => group.length > 0)

  const name = row.label || 'info'
  const label = (
    <input
      value={row.label}
      onChange={(e) => onChange({ ...row, label: e.target.value })}
      placeholder="Info"
      aria-label="Info"
      maxLength={100}
      // (on the article's box, in the dark theme: a warm grey, under the values)
      className={`${INPUT} flex-1 text-small font-medium dark:[.ui-info-box_&]:text-[#a39686]`}
    />
  )
  // The popup menu (Dropdown's look and pop-in), not the dots of the sidebar rows
  const more = (
    <div className="-ms-1 flex w-0 shrink-0 items-center overflow-hidden group-hover/row:ms-0 group-hover/row:w-auto has-[[aria-expanded=true]]:ms-0 has-[[aria-expanded=true]]:w-auto has-[button:focus-visible]:ms-0 has-[button:focus-visible]:w-auto">
      {/* An ✕ right of the ⋯ removes the row at once (the menu's Delete does the same); both show while the pointer is on the row */}
      <IconMenu label={`More: ${name}`} icon={MoreIcon} groups={menu} turn={false} show="hover" />
      <IconButton icon={CloseIcon} label={`Remove ${name}`} size="sm" onClick={onRemove} className={ICON_SHOW.hover} />
    </div>
  )
  const head = (
    <div className="flex items-center gap-1">
      {grip}
      {label}
      {more}
    </div>
  )

  if (row.kind === 'value' || row.kind === 'date') {
    return (
      <div className={ROW}>
        <div className="flex items-center gap-1">
          {grip}
          {label}
          <input
            type={row.kind === 'date' ? 'date' : 'text'}
            value={row.value}
            onChange={(e) => onChange({ ...row, value: e.target.value })}
            placeholder="Value"
            aria-label={`${name}: ${row.kind === 'date' ? 'date' : 'value'}`}
            maxLength={200}
            className={`${INPUT} flex-1 text-end text-body`}
          />
          {more}
        </div>
      </div>
    )
  }
  if (row.kind === 'period') {
    return (
      <div className={ROW}>
        {head}
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={row.from}
            onChange={(e) => onChange({ ...row, from: e.target.value })}
            aria-label={`${name}: from`}
            className={`${INPUT} flex-1 text-small`}
          />
          <span aria-hidden className="text-fg-muted">
            –
          </span>
          <input
            type="date"
            value={row.to}
            onChange={(e) => onChange({ ...row, to: e.target.value })}
            aria-label={`${name}: to`}
            className={`${INPUT} flex-1 text-small`}
          />
        </div>
      </div>
    )
  }
  if (row.kind === 'link') {
    return (
      <div className={ROW}>
        {head}
        <input
          value={row.text}
          onChange={(e) => onChange({ ...row, text: e.target.value })}
          placeholder="Link text"
          aria-label={`${name}: link text`}
          maxLength={200}
          className={`${INPUT} text-body`}
        />
        <AddressInput label={`${name}: address`} value={row.url} onCommit={(url) => onChange({ ...row, url })} />
      </div>
    )
  }
  if (row.kind === 'coordinates') {
    return (
      <div className={ROW}>
        {head}
        <div className="flex items-center gap-2">
          <DegreeInput label={`${name}: latitude`} placeholder="Latitude" value={row.lat} onCommit={(lat) => onChange({ ...row, lat })} />
          <DegreeInput label={`${name}: longitude`} placeholder="Longitude" value={row.lng} onCommit={(lng) => onChange({ ...row, lng })} />
        </div>
      </div>
    )
  }
  if (row.kind === 'image') {
    // The row's label is the caption
    return (
      <div className={ROW}>
        <Picture image={row.image} onChange={(image) => onChange({ ...row, image })} onUploadImage={onUploadImage} onUploadError={onUploadError} />
        <div className="flex items-center gap-1">
          {grip}
          <input
            value={row.label}
            onChange={(e) => onChange({ ...row, label: e.target.value })}
            placeholder="Caption"
            aria-label="Caption"
            maxLength={100}
            className={`${INPUT} flex-1 text-small text-fg-muted`}
          />
          {more}
        </div>
      </div>
    )
  }
  if (row.kind === 'list') return <ListRow row={row} head={head} onChange={onChange} />
  return (
    <div className={ROW}>
      {head}
      <Description row={row} onChange={onChange} />
    </div>
  )
}

/**
 * A link's address: it is kept as typed, but only sent on once it is one the server takes (an address with http, https or mailto; a bare
 * domain gets https://), so a half-typed one is never a failed save. Red while it is not one.
 */
function AddressInput({ label, value, onCommit }: { label: string; value: string; onCommit: (url: string) => void }) {
  const [text, setText] = useState(value)
  const valid = normalizeAddress(text) !== null
  return (
    <input
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const url = normalizeAddress(e.target.value)
        if (url !== null) onCommit(url)
      }}
      onBlur={() => {
        const url = normalizeAddress(text)
        if (url !== null) setText(url)
      }}
      placeholder="https://…"
      inputMode="url"
      aria-label={label}
      aria-invalid={!valid}
      title={valid ? undefined : 'An address starting with http://, https:// or mailto:'}
      maxLength={500}
      className={`${INPUT} text-small ${valid ? 'text-fg-muted' : 'text-danger'}`}
    />
  )
}

/** A latitude or longitude: kept as typed, sent on only once it is a number the server takes (like AddressInput) */
function DegreeInput({ label, placeholder, value, onCommit }: { label: string; placeholder: string; value: string; onCommit: (degrees: string) => void }) {
  const [text, setText] = useState(value)
  const valid = normalizeDegree(text) !== null
  return (
    <input
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const degrees = normalizeDegree(e.target.value)
        if (degrees !== null) onCommit(degrees)
      }}
      onBlur={() => {
        const degrees = normalizeDegree(text)
        if (degrees !== null) setText(degrees)
      }}
      placeholder={placeholder}
      inputMode="decimal"
      aria-label={label}
      aria-invalid={!valid}
      maxLength={13}
      className={`${INPUT} w-0 flex-1 text-small ${valid ? '' : 'text-danger'}`}
    />
  )
}

/** A label and a numbered or bulleted list: Enter adds an item below, Backspace in an empty one removes it */
function ListRow({ row, head, onChange }: { row: Extract<InfoRow, { kind: 'list' }>; head: ReactNode; onChange: (row: InfoRow) => void }) {
  const list = useRef<HTMLOListElement & HTMLUListElement>(null)
  const focusItem = (i: number) => requestAnimationFrame(() => list.current?.querySelectorAll('input')[i]?.focus())
  const setItems = (items: string[]) => onChange({ ...row, items })
  const keyDown = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      setItems([...row.items.slice(0, i + 1), '', ...row.items.slice(i + 1)])
      focusItem(i + 1)
    } else if (e.key === 'Backspace' && row.items[i] === '' && row.items.length > 1) {
      e.preventDefault()
      setItems(row.items.filter((_, j) => j !== i))
      focusItem(Math.max(0, i - 1))
    }
  }
  const ordered = row.ordered !== false
  const List = ordered ? 'ol' : 'ul'
  return (
    <div className={ROW}>
      {head}
      <List ref={list} className={`flex ${ordered ? 'list-decimal' : 'list-disc'} flex-col ps-5 text-body marker:text-fg-muted`}>
        {row.items.map((item, i) => (
          <li key={i}>
            <input
              value={item}
              onChange={(e) => setItems(row.items.map((old, j) => (j === i ? e.target.value : old)))}
              onKeyDown={(e) => keyDown(e, i)}
              placeholder={`Info ${i + 1}`}
              aria-label={`${row.label || 'Info'}: item ${i + 1}`}
              maxLength={200}
              className={`${INPUT} w-full`}
            />
          </li>
        ))}
      </List>
    </div>
  )
}

/** A description: a text area while it is edited; with Bullets ticked, its lines show as bullets otherwise */
function Description({ row, onChange }: { row: Extract<InfoRow, { kind: 'text' }>; onChange: (row: InfoRow) => void }) {
  const [editing, setEditing] = useState(false)
  const lines = row.text.split('\n').filter((l) => l.trim() !== '')
  if (row.bullets && !editing && lines.length > 0) {
    return (
      // Clicked (or Enter), it turns back into the text area
      <ul
        tabIndex={0}
        aria-label={`${row.label || 'Info'}: description (edit)`}
        onClick={() => setEditing(true)}
        onKeyDown={(e) => e.key === 'Enter' && setEditing(true)}
        className="cursor-text list-disc ps-5 text-body focus-visible:outline-2 focus-visible:outline-accent"
      >
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    )
  }
  return (
    <TextAreaField
      label={`${row.label || 'Info'}: description`}
      value={row.text}
      onChange={(e) => onChange({ ...row, text: e.target.value })}
      onBlur={() => setEditing(false)}
      autoFocus={editing}
      placeholder="Description"
      maxLength={2000}
      className="text-body"
    />
  )
}
