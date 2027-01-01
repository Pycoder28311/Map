import { useEditorState, type Editor } from '@tiptap/react'
import { useState } from 'react'
import { CloseIcon } from '../../../components/ui/icons/icons'
import Button from '../../../components/ui/buttons/Button'
import IconButton from '../../../components/ui/buttons/IconButton'
import HoverInfo, { TIP_DELAY } from '../../../components/ui/overlays/HoverInfo'
import BarPopover from '../../../components/ui/overlays/BarPopover'
import { BAR_LOOK } from '../toolbar/barLook'
import { Separator, TextButton } from '../toolbar/parts'
import AutolinkPanel from './AutolinkPanel'
import type { AutoRule } from './autolink'
import FollowPicker from './FollowPicker'
import JumpPicker from './JumpPicker'
import { personById } from '../../people/mockPeople'
import type { ArticleText } from '../text/articleText'
import { resolveJump } from './jumpTargets'
import { currentLink, insertArticleLink, LINK_EDIT, removeArticleLink, setArticleLink } from './linkExtensions'
import MessageLinkForm from '../messages/MessageLinkForm'
import { RealLinkForm } from './LinkForms'
import { LINK_KINDS, type LinkKindId, type LinkPopout } from './linkKinds'
import { newId, toHref, type ArticleLink } from './linkHref'
import ObjectPicker from './ObjectPicker'
import { keepFocus } from '../../../lib/keepFocus'

export type { LinkPopout } from './linkKinds'

type Props = {
  editor: Editor | null
  /** The article's text (Jump link and the Autolinker read all of it) */
  text: ArticleText
  /** The article itself (`article:<id>`): not offered as a target */
  self: string
  /** The article's id (its messages are written on it) */
  articleId: string
  /** Shown even with nothing selected (the toolbar's Link types is pressed) */
  expanded: boolean
  /**
   * Where it is: `docked`, its own box under the toolbar; `floating`, over the text above the caret's row (typing `@`), with an X that
   * closes it (`onClose`)
   */
  placement?: 'docked' | 'floating'
  onClose?: () => void
  /** Typing `@`: the `@` and what was typed after it (in the editor's document). A link picked is written there as words of its own */
  insertAt?: { from: number; to: number } | null
  /** Which popout is open (the page opens one too: a message's Edit) */
  open: LinkPopout | null
  onOpenChange: (open: LinkPopout | null) => void
  /** The article's autolinkers (its field: the page holds them), changed with `onRules`; `userId`: who makes a new one */
  rules: AutoRule[]
  onRules: (rules: AutoRule[]) => void
  userId: string
}

/**
 * The links row, a bar like the toolbar (the same box and buttons), with its name (Types of Links) at its left: Link, Attach Content, Jump link, Follow and Message, then the Autolinker.
 * Docked under the toolbar it shows only while some words are selected, or the toolbar's Link types is pressed (and, so nothing vanishes under the pointer, while
 * one of its popouts is open or a jump's place is being marked); floating, it is the `@` menu, and a link picked is written at the `@`. Each makes the selected words a link, written only in the text's HTML (linkHref.ts; a
 * Message also writes the message on the server, and the link keeps its id); on a link of its kind it opens on it,
 * with Remove. The Autolinker joins the other kinds (all but Message) into one panel with one big input (AutolinkPanel)
 */
export default function LinkRow({ editor, text, self, articleId, expanded, placement = 'docked', onClose, insertAt = null, open, onOpenChange, rules, onRules, userId }: Props) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return null
      const { from, to, empty } = e.state.selection
      return { empty, link: currentLink(e), words: e.state.doc.textBetween(from, to, ' ') }
    },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  })
  // Jump link's "Mark a place…": the words that will jump, while the place is being selected
  const [marking, setMarking] = useState<{ from: number; to: number } | null>(null)
  if (!editor || !state) return null
  if (!expanded && !insertAt && state.empty && open === null && marking === null) return null

  const auto = open === 'auto'
  const close = () => onOpenChange(null)
  const current = (id: LinkKindId) => (state.link && LINK_KINDS.find((b) => b.id === id)!.kinds.includes(state.link.kind) ? state.link : null)
  const toggle = (id: LinkPopout) => {
    // On a link with no selection: the whole link is selected first, so its words show and change together
    if (id !== 'auto' && state.empty && current(id)) editor.chain().extendMarkRange('link').run()
    onOpenChange(open === id ? null : id)
  }
  /** The words a link written at the `@` shows: the name given, or its target's own */
  const wordsOf = (link: ArticleLink, given?: string) => {
    if (given?.trim()) return given.trim()
    if (link.kind === 'url' || link.kind === 'project-url') return link.url
    if (link.kind === 'person') return personById(link.personId)?.name ?? 'Someone'
    if (link.kind === 'jump') return resolveJump(text.doc(), link.to)?.text || 'Section'
    return 'Link'
  }
  const apply = (link: ArticleLink, words?: string) => {
    if (insertAt) insertArticleLink(editor, insertAt, wordsOf(link, words), link)
    else setArticleLink(editor, link, words)
    close()
  }
  const remove = () => {
    removeArticleLink(editor)
    close()
  }

  const startMarking = () => {
    const { from, to } = editor.state.selection
    setMarking({ from, to })
    close()
  }
  const { from, to } = editor.state.selection
  const canMark = !!marking && !state.empty && (to <= marking.from || from >= marking.to)
  const mark = () => {
    if (!marking || !canMark) return
    const type = editor.schema.marks.link
    const id = newId()
    const tr = editor.state.tr
      .addMark(from, to, type.create({ href: toHref({ kind: 'anchor', id }) }))
      .addMark(marking.from, marking.to, type.create({ href: toHref({ kind: 'jump', to: `a:${id}` }) }))
      .setMeta(LINK_EDIT, true)
    editor.view.dispatch(tr)
    setMarking(null)
  }

  const form = (id: LinkKindId) => {
    const link = current(id)
    const onRemove = link ? remove : undefined
    switch (id) {
      case 'url':
        return (
          <RealLinkForm
            url={link?.kind === 'url' ? link.url : ''}
            name={state.words}
            onApply={(url, name) => apply({ kind: 'url', url }, name)}
            onRemove={onRemove}
          />
        )
      case 'object':
        return (
          <div className="flex flex-col gap-2">
            <ObjectPicker
              exclude={self}
              chosen={link?.kind === 'object' ? link : null}
              onPick={(hit) => apply({ kind: 'object', type: hit.type, id: hit.id }, insertAt ? hit.title : undefined)}
            />
            {onRemove && (
              <Button tone="gray" size="sm" className="self-end" onClick={onRemove}>
                Remove
              </Button>
            )}
          </div>
        )
      case 'msg':
        // Opened only while it shows (it reads the message, and keeps the words it was opened on)
        return open === 'msg' && <MessageLinkForm editor={editor} articleId={articleId} link={link?.kind === 'msg' ? link : null} onDone={close} onRemove={onRemove} />
      case 'jump':
        return (
          <JumpPicker
            text={text}
            chosen={link?.kind === 'jump' ? link.to : null}
            onPick={(to) => apply({ kind: 'jump', to })}
            onMarkPlace={state.empty ? undefined : startMarking}
            onRemove={onRemove}
          />
        )
      case 'follow':
        return <FollowPicker chosen={link} onPick={(l) => apply(l)} onRemove={onRemove} />
    }
  }

  return (
    // Its own box, solid (it lies over the text); the popouts hang under the whole row (its full width, centred)
    <div className={`${BAR_LOOK} relative isolate flex flex-col bg-surface ${placement === 'floating' ? 'shadow-xl' : ''}`}>
      {placement === 'floating' && onClose && (
        // Its X: on the box's top right corner, as the edit bar's was
        <div className="absolute end-0 top-0 z-20 translate-x-1/2 -translate-y-1/2 border border-line bg-surface shadow-md">
          <IconButton icon={CloseIcon} label="Close the links" size="xs" onMouseDown={keepFocus} onClick={onClose} />
        </div>
      )}
      <div className="grid animate-share-pop max-w-full grid-cols-[1fr_auto_1fr] items-center gap-x-base">
        {/* The row's name at its left, the five kinds in the middle, the Autolinker at its right */}
        <span className="justify-self-start px-1.5 text-[1rem] leading-none whitespace-nowrap text-fg-muted">Types of Links</span>
        {/* The five kinds, underline buttons: the chosen one is underlined (all but Message while the Autolinker is open, which it can't make) */}
        <div role="group" aria-label="Links" className="flex flex-wrap items-center gap-base">
          {LINK_KINDS.map((b) => {
            // At an `@` there are no words yet: every kind but Message (it needs words already written)
            const enabled = !state.empty || !!current(b.id) || (!!insertAt && b.id !== 'msg')
            const skipped = auto && b.id === 'msg'
            return (
              <BarPopover
                key={b.id}
                label={b.label}
                open={open === b.id}
                onOpenChange={(next) => onOpenChange(next ? b.id : null)}
                width={b.width}
                align="center"
                trigger={
                  <TextButton
                    icon={b.icon}
                    label={b.label}
                    active={open === b.id || (auto && !skipped) || !!current(b.id)}
                    disabled={!enabled || skipped}
                    tip={skipped ? 'The Autolinker does not make messages.' : enabled ? b.tip : insertAt ? 'Select words you wrote to make them a message.' : 'Select some words first.'}
                    onClick={() => toggle(b.id)}
                  />
                }
              >
                {form(b.id)}
              </BarPopover>
            )
          })}
        </div>
        {/* At the row's right end */}
        <div className="flex items-center gap-base justify-self-end">
          <Separator />
          <HoverInfo title="Autolinker" text="Links the words you choose everywhere they are written in the article." side="top" delay={TIP_DELAY}>
            <Button
              variant="underline"
              size="sm"
              aria-pressed={auto}
              onMouseDown={keepFocus}
              onClick={() => toggle('auto')}
              // (as the toolbar's Link types: muted gold in the dark theme, brighter when hovered)
              className="font-normal! [--btn-font-size:1rem]! dark:[--btn-hover-text:#d9b56a]! dark:[--btn-text:#b8975a]!"
            >
              Autolinker
            </Button>
          </HoverInfo>
        </div>
        {/* Its own modal (AutolinkPanel: the shared one, with no zoom) */}
        {auto && <AutolinkPanel text={text} self={self} startText={state.words} rules={rules} onRules={onRules} userId={userId} onClose={close} />}
      </div>
      {marking && (
        <div
          role="status"
          className="mt-1 inline-flex flex-wrap items-center gap-2 rounded-(--card-radius) border border-accent bg-surface px-2 py-1 text-small shadow-sm"
        >
          <span>Select the place to jump to, then</span>
          <Button size="sm" disabled={!canMark} onMouseDown={keepFocus} onClick={mark}>
            Mark it
          </Button>
          <Button tone="gray" size="sm" onClick={() => setMarking(null)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  )
}
