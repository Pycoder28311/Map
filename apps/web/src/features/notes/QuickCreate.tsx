import type { Editor } from '@tiptap/react'
import { dogEar, noteSheet, PAPER_STAINS, paperOutline, pixelOutline, type NoteSheet } from '../../components/ui/pixel/paperSheet'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import Button from '../../components/ui/buttons/Button'
import RichTextToolbar from '../../components/ui/editors/RichTextToolbar'
import RichTextField from '../../components/ui/fields/RichTextField'
import { ExpandIcon, BackIcon, ForwardIcon, AddIcon } from '../../components/ui/icons/icons'
import IconButton from '../../components/ui/buttons/IconButton'
import { keepFocus } from '../../lib/keepFocus'
import ExtendMenu, { type ExtendMenuItem } from '../../components/ui/overlays/ExtendMenu'
import { actionsOf } from '../../lib/resource/hooks'
import { resourcesWith } from '../../resources/registry'
import InputBox from '../../components/ui/fields/InputBox'
import TitleInput from '../../components/ui/fields/TitleInput'
import { isFirstLine } from './editorKeys'

// Full class strings so Tailwind can detect them at build time.
const ANIMATE = 'duration-200 ease-out motion-reduce:transition-none'
// A row that grows from nothing (the title on top, the footer below): its grid row goes 0fr → 1fr
const GROW = `grid transition-[grid-template-rows,opacity] ${ANIMATE}`
/** The tall box's toolbar: what always shows, and what its arrow adds */
const BASIC_FORMATS = ['bold', 'italic', 'bulletList']
const MORE_FORMATS = ['underline', 'strike', 'orderedList', 'taskList', 'heading', 'blockquote', 'undo', 'redo', 'size']
// Starts once the bottom part has grown (its duration, in ANIMATE)
const AFTER_GROW = 'delay-200'
// What the input can make: the resources with the quickCreate surface (the notes and the articles), in the UI config's order
const QUICK = resourcesWith('quickCreate')
const KINDS: ExtendMenuItem<string>[] = QUICK.map((r) => ({ value: r.name, label: r.ui.label, icon: r.ui.icon }))
// The last kind chosen, kept for the session (not across reloads)
let lastKind = QUICK[0].name
const FIELD = 'w-full resize-none bg-transparent px-4 text-fg outline-none placeholder:text-fg-subtle'

/**
 * The wide "Take a note…" input (Dashboard), which makes a note or an article: folded, a Note / Article dropdown at the right of the text; open, two buttons beside Create. Clicked, it comes in front with a subtle shadow and a
 * title field grows on top of it, in the same white card, under a thin gray line. The text stays
 * exactly where it was: the card grows upward (title) and downward (Create) over the page, which
 * keeps the folded card's place, so nothing around it moves. ArrowUp on the
 * text's first line moves to the title; the title grows to heading size while focused or filled.
 * Opening, Create slides in at the bottom right, with the format buttons on the left. Create (or Ctrl/⌘+Enter) makes the note
 * on the server (and says so if it could not); a click outside or Esc folds the card back, keeping the draft.
 */
/** The tall box's pixels (px): its worn edge, its dog-ear and its border are drawn in steps of this, like the pixel art round it */
const PX = 2
/** The tall box's colours: its sheet's (paperSheet.ts, from brown_paper in styles/colourStyles.ts) */
const TALL = noteSheet()
/** The tall box's paper corners: square, as a sheet's, the top right one folded over (a dog-ear this many px along each edge) */
const FOLD = 8 * PX
/** The sheet's outline in pixel steps, its edges worn, the dog-ear cut off the top right */
const PAPER_CORNERS = paperOutline({ px: PX, fold: FOLD, seed: 11, across: 48, down: 8 })
const DOG_EAR = dogEar(PX, FOLD)

/** tall (gray-brown paper): the format buttons pale, brighter when hovered, their brackets a muted tan */
const TOOL_INK = '[&_button]:[--btn-bracket-color:var(--fg-subtle)] [&_button]:[--btn-hover-text:var(--fg)] [&_button]:[--btn-text:var(--fg-muted)]'

/** tall: small format buttons close together, with no background: hovered, one pops up */
const TOOL_SIZE = '[&_[role=toolbar]]:gap-0 [&_button]:aspect-auto [&_button]:h-7 [&_button]:px-1.5 [&_button]:py-0 [&_button]:!bg-transparent [&_button]:!shadow-none [&_button]:transition-[translate,scale,color] [&_button:hover]:-translate-y-0.5 [&_button:hover]:scale-110 [&_button>svg]:size-3.5 [&_select]:h-7'

/** tall: Create is its word alone in the buttons' pixel font, in the sheet's ink: hovered, it only rises a little */
const CREATE_LOOK =
  '[--btn-font:var(--font-pixel)] [--btn-font-size:20px] [--btn-line-height:20px] [--btn-font-weight:700] [--btn-letter-spacing:0.5px] [--btn-underline-thickness:0px] [--btn-hover-text:var(--fg)] [--btn-text:var(--fg-muted)] ' +
  '[-webkit-font-smoothing:none] !transition-[translate,color] enabled:hover:-translate-y-0.5'

/** The words' and lines' colours inside the tall box */
const inkOf = (sheet: NoteSheet) =>
  ({
    '--fg': sheet.fg,
    '--fg-subtle': sheet.subtle,
    '--fg-muted': sheet.muted,
    '--line': sheet.line,
    '--color-fg': sheet.fg,
    '--color-fg-subtle': sheet.subtle,
    '--color-fg-muted': sheet.muted,
    '--color-line': sheet.line,
  }) as Record<string, string>

/** `tall`: notes only (no Note / Article choice), its text area three lines tall, folded or not, and its bottom bar (format
 *  buttons, Create) always shown as a second row; a sheet of parchment with square corners, the top right one folded over, as on the Dashboard over its big buttons; else one line, and the bar only while open */
export default function QuickCreate({ tall = false }: { tall?: boolean } = {}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const editorRef = useRef<Editor | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const titleBoxRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  // tall: the arrow after the formats shows the rest of them
  const [more, setMore] = useState(false)
  const [title, setTitle] = useState('')
  // The text is HTML ('' when it has no words); `drafts` starts a fresh editor after Create
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState(0)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [kindName, setKindName] = useState(lastKind)
  // tall (the Dashboard's): notes only, no choice of kind
  const kind = (tall ? QUICK.find((r) => r.name === 'notes') : QUICK.find((r) => r.name === kindName)) ?? QUICK[0]
  const textPlaceholder = kind.ui.fields.find((f) => !f.heading)?.placeholder ?? 'Take a note…'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The folded card's height (the place it keeps in the page) and the title's (how far the card moves up)
  const [size, setSize] = useState({ folded: 0, title: 0 })
  // The Note / Article button: its width, and its distance from the row's top and bottom, which it also keeps from the card's right edge
  const rowRef = useRef<HTMLDivElement>(null)
  const kindRef = useRef<HTMLDivElement>(null)
  const [kindBox, setKindBox] = useState({ width: 0, gap: 4 })

  const canCreate = title.trim() !== '' || text !== ''
  // The bottom bar (format buttons, kinds, Create): always there when tall, else only while open
  const bar = open || tall

  // Measured while folded (open, the button is hidden): the button is centred in the text row, so its top and bottom gaps are equal
  useLayoutEffect(() => {
    const row = rowRef.current
    const slot = kindRef.current
    if (!row || !slot) return
    const measure = () => {
      if (row.offsetHeight > 0 && slot.offsetHeight > 0) setKindBox({ width: slot.offsetWidth, gap: Math.max(0, (row.offsetHeight - slot.offsetHeight) / 2) })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(slot)
    return () => observer.disconnect()
  }, [kindName])

  // Open: a press anywhere outside folds it back (the dropdown's menu is inside it in the DOM)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // Measured once: both are fixed (folded, the text shows one line; the title's height never changes)
  useLayoutEffect(() => {
    setSize({
      folded: cardRef.current?.offsetHeight ?? 0,
      title: titleBoxRef.current?.scrollHeight ?? 0,
    })
  }, [])

  const fold = () => {
    setOpen(false)
    const active = document.activeElement
    if (active instanceof HTMLElement && rootRef.current?.contains(active)) active.blur()
  }

  const create = async () => {
    if (!canCreate || busy) return
    setBusy(true)
    setError(null)
    try {
      await actionsOf(kind).create({ title: title.trim(), content: text })
      setTitle('')
      setText('')
      setDrafts((n) => n + 1)
      fold()
    } catch (e) {
      // The draft stays, so nothing typed is lost
      setError(e instanceof Error ? e.message : `Could not create the ${kind.ui.label.toLowerCase()}.`)
    } finally {
      setBusy(false)
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void create()
    } else if (e.key === 'Escape' && !rootRef.current?.querySelector(':popover-open, [aria-haspopup="menu"][aria-expanded="true"]')) {
      // (Esc in an open menu only closes the menu)
      fold()
    }
  }

  const chooseKind = (next: string) => {
    lastKind = next
    setKindName(next)
  }

  const onEditor = useCallback((next: Editor | null) => {
    editorRef.current = next
    setEditor(next)
  }, [])

  // ArrowUp on the text's first line: to the title, caret at its end
  const onTextKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' || e.shiftKey || !isFirstLine(editorRef.current)) return
    e.preventDefault()
    const input = titleRef.current
    input?.focus()
    input?.setSelectionRange(input.value.length, input.value.length)
  }

  // ArrowDown or Enter in the title: to the text, caret at its start
  const onTitleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'Enter') || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    editorRef.current?.commands.focus('start')
  }

  return (
    // Keeps the folded card's place in the page; the open card lies over what's around it
    <div
      ref={rootRef}
      style={{
        height: size.folded || undefined,
        // tall: its border drawn round its worn paper edge and the dog-ear's steps (an outline 1px thick that follows the clipped shape)
        filter: tall ? pixelOutline(2, TALL.border) : undefined,
      }}
      className={`relative ${open ? 'z-30' : ''}`}
    >
      <InputBox
        as="div"
        row={false}
        ref={cardRef}
        // Only a field opens it (the text or the title): the Note / Article button, and its menu, don't
        onFocus={(e) => {
          if (e.target instanceof HTMLInputElement || (e.target instanceof HTMLElement && e.target.isContentEditable)) setOpen(true)
        }}
        // Tabbing out folds it too
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
        }}
        onKeyDown={onKeyDown}
        // Open: its top goes up by the title's height as the title gets that tall, both from one animated length (--note-grow,
        // styles/fields.css), so the text under them stays exactly where it is
        style={{
          ...(open ? { boxShadow: 'inset 0 0 0 var(--row-border-width) var(--row-border-color), var(--lift-shadow)' } : {}),
          ['--note-grow' as string]: open ? `${size.title}px` : '0px',
          // tall (on the Dashboard): square paper corners, the top right one cut off where it is folded over
          ...(tall
            ? ({
                borderRadius: 0,
                clipPath: PAPER_CORNERS,
                // a few stains of age instead of the fields' pixel-corner marks
                backgroundImage: PAPER_STAINS,
                backgroundSize: 'auto',
                backgroundPosition: '0 0',
                // parchment (its border drawn round the steps by the wrapper instead), its words pale, its edge aged
                boxShadow: TALL.edge,
                ['--input-bg' as string]: TALL.bg,
                ['--input-bg-now' as string]: TALL.bg,
                ['--row-border-width' as string]: '0px',
                ...inkOf(TALL),
                // dark paper: the Text size menu's list opens dark too, so its pale words read
                colorScheme: TALL.dark ? 'dark' : 'light',
              } as CSSProperties)
            : {}),
        }}
        // overflow-hidden: Create slides in from beyond the right edge
      className={`absolute top-[calc(0px-var(--note-grow))] inset-x-0 flex flex-col transition-[box-shadow,--note-grow] ${ANIMATE} ${
        // Open: clips Create sliding in from the right. Folded: nothing
        open ? 'overflow-hidden' : ''
      }`}
      >
        {/* tall: the dog-ear's back, the corner folded down onto the sheet (a little shadow under its edge) */}
        {tall && (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 right-0 z-10"
            style={{ width: FOLD, height: FOLD, backgroundColor: TALL.fold, clipPath: DOG_EAR }}
          />
        )}
        {/* The title, on top, as tall as the card has moved up; out of the tab order while folded */}
        <div className={`h-(--note-grow) shrink-0 overflow-hidden transition-opacity ${ANIMATE} ${open ? '' : 'opacity-0'}`} inert={!open}>
          <div ref={titleBoxRef} className={tall ? 'pt-[3px]' : undefined}>
            <TitleInput
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={onTitleKeyDown}
              placeholder="Title"
              aria-label="Title"
              // tall: shorter, so the line sits closer under it, and 12px in like the text
              className={tall ? '!h-9 !px-3 !text-[18px] focus:!text-[22px] [&:not(:placeholder-shown)]:!text-[22px]' : 'px-4'}
            />
            {/* The gray line between title and text */}
            <div aria-hidden className={`bg-line ${tall ? 'mx-3 h-[2px]' : 'mx-4 h-px'}`} />
          </div>
        </div>

        {/* Folded, the text shows its first line only (its first two when `tall`, and it is two lines tall from the start, less 12px: 4 of its padding above and 8 of its height); open, it grows with its lines. Folded, the Note / Article button is at its right, a dropdown
            like the rows' Sort by, as far from the right edge as from the top and bottom (out of the way once open: the two buttons are beside Create) */}
        <div ref={rowRef} className={`${tall ? FIELD.replace('px-4', 'px-3') : FIELD} relative flex items-start ${tall ? 'pt-2 text-body [&_p.is-editor-empty]:before:text-[18px]' : 'py-3 text-body'}`}>
          <div
            style={{ marginInlineEnd: bar ? 0 : kindBox.width + kindBox.gap - 16 + 8 }}
            className={`${tall ? 'min-h-[57px]' : 'min-h-[1lh]'} min-w-0 flex-1 transition-[margin] ${ANIMATE} ${open ? 'max-h-[50vh] overflow-y-auto' : tall ? 'max-h-[3lh] overflow-hidden' : 'max-h-[1lh] overflow-hidden'}`}
          >
            <RichTextField
              key={drafts}
              value={text}
              onChange={setText}
              onEditor={onEditor}
              onKeyDown={onTextKeyDown}
              placeholder={textPlaceholder}
              label="Text"
              minHeight={tall ? 'min-h-[57px]' : 'min-h-0'}
            />
          </div>
          {!tall && (
            <div
              ref={kindRef}
              inert={bar}
              style={{ insetInlineEnd: kindBox.gap }}
              className={`absolute top-1/2 -translate-y-1/2 transition-opacity ${ANIMATE} ${bar ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
            >
              <ExtendMenu variant="ghost" label="Kind" items={KINDS} value={kind.name} onSelect={chooseKind}>
                <kind.ui.icon aria-hidden className="size-4" />
                {kind.ui.label}
                <ExpandIcon aria-hidden className="ui-extend-flip size-4" />
              </ExtendMenu>
            </div>
          )}
        </div>

        {open && error && (
          <p role="alert" className="px-4 pb-1 text-small text-danger">
            {error}
          </p>
        )}

        {/* The bottom part, growing below (Create lies over it) */}
        <div className={`${GROW} ${bar ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className="min-h-0 overflow-hidden">
            <div className={tall ? 'h-9' : 'h-11'} />
          </div>
        </div>

        {/* The format buttons, at the bottom left of the open card (tall: as far up from its bottom as Create) */}
        <div inert={!bar} className={`absolute ${tall ? 'bottom-2 left-3' : 'bottom-1 left-2'} transition-opacity ${ANIMATE} ${bar ? `opacity-100 ${AFTER_GROW}` : 'opacity-0'}`}>
          {tall ? (
            <div className={`flex items-center ${TOOL_INK} ${TOOL_SIZE}`}>
              <RichTextToolbar editor={editor} only={BASIC_FORMATS} />
              {more && <RichTextToolbar editor={editor} only={MORE_FORMATS} />}
              {/* last of all: an arrow that opens the rest of the formats, pointing back while they show */}
              {editor && (
                <IconButton
                  icon={more ? BackIcon : ForwardIcon}
                  label={more ? 'Less formatting' : 'More formatting'}
                  aria-expanded={more}
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setMore((m) => !m)
                    // (opens the card, if folded)
                    editor.commands.focus()
                  }}
                />
              )}
            </div>
          ) : (
            <RichTextToolbar editor={editor} only={['bold', 'italic', 'size']} />
          )}
        </div>

        {/* Create (and the kinds), at the bottom right (tall: its word 18px in from the right, level with the format buttons) */}
        <div
          inert={!bar}
          className={`absolute ${tall ? 'right-4 bottom-2' : 'right-1 bottom-1'} ${
            bar ? `translate-x-0 opacity-100 transition-[translate,opacity] ${ANIMATE} ${AFTER_GROW}` : 'translate-x-[calc(100%+1rem)] opacity-0'
          }`}
        >
          <div className="flex items-center gap-sm">
            {/* Open: not a dropdown, one button for each kind; the chosen one is outlined */}
            {!tall &&
              QUICK.map((r) => (
                <Button key={r.name} variant={r === kind ? 'primary' : 'underline'} icon={r.ui.icon} onClick={() => chooseKind(r.name)} aria-pressed={r === kind}>
                  {r.ui.label}
                </Button>
              ))}
            <Button
              // tall (on the Dashboard): its word and a +, no line under it (CREATE_LOOK)
              variant={tall ? 'underline' : 'primary'}
              className={tall ? CREATE_LOOK : ''}
              iconRight={tall ? AddIcon : undefined}
              onClick={() => void create()}
              disabled={!canCreate || busy}
              title="Create (Ctrl+Enter)"
            >
              {busy ? 'Creating…' : 'Create'}
            </Button>
          </div>
        </div>
      </InputBox>
    </div>
  )
}
