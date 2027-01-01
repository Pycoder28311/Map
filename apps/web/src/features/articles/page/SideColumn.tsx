import type { Editor } from '@tiptap/react'
import type { LinkRange } from '../links/docLinks'
import ContentsTree from '../side/ContentsTree'
import MessagesList from '../side/MessagesList'
import NotesPanel from '../side/NotesPanel'
import type { SidePart } from '../side/RoundTools'
import type { ArticleText } from '../text/articleText'
import { COLUMN_MOVE } from './pageConfig'

/** An element that takes another's place in the column: it fades in */
const PART_IN = 'animate-[labels-in_250ms_ease-out] motion-reduce:animate-none'

type Props = {
  /** The page is too narrow to have the column beside the article: it opens over the text */
  narrow: boolean
  /** An element is open; `kept`: what the column shows (kept while it slides closed) */
  open: boolean
  kept: Set<SidePart>
  text: ArticleText
  editor: Editor | null
  articleId: string
  canEdit: boolean
  /** Messages: a message clicked (it opens beside its words), and its Edit */
  onOpenMessage: (range: LinkRange) => void
  onEditMessage: (range: LinkRange) => void
}

/** The left column: the one element its round button opened (Contents, Messages or Notes): beside the article on a wide page, over the text on a narrow one */
export default function SideColumn({ narrow, open, kept, text, editor, articleId, canEdit, onOpenMessage, onEditMessage }: Props) {
  const parts = (
    <>
      {kept.has('contents') && (
        <div key="contents" className={PART_IN}>
          <ContentsTree text={text} />
        </div>
      )}
      {kept.has('messages') && (
        <div key="messages" className={PART_IN}>
          <MessagesList text={text} editor={editor} articleId={articleId} canEdit={canEdit} onOpen={onOpenMessage} onEdit={onEditMessage} />
        </div>
      )}
      {kept.has('notes') && (
        <div key="notes" className={PART_IN}>
          <NotesPanel articleId={String(articleId)} />
        </div>
      )}
    </>
  )
  return narrow ? (
    open && (
      // Over the text's left side, under the round buttons
      <aside aria-label="Article tools" className="absolute start-6 top-24 z-40 flex max-h-[calc(100vh-8rem)] w-113 animate-dropdown-in flex-col gap-3 overflow-y-auto rounded-(--card-radius) bg-surface p-1 shadow-xl motion-reduce:animate-none">
        {parts}
      </aside>
    )
  ) : (
    // Beside the article: its place opens and closes smoothly, held by its right edge, so the column and the article move as one. The article
    // keeps its width (ArticlePage), so it is only moved, its text never laid out again on the way
    <div inert={!open} className={`flex shrink-0 justify-end overflow-x-clip ${COLUMN_MOVE} ${open ? 'me-4 w-88' : 'me-0 w-0'}`}>
      <aside
        aria-label="Article tools"
        className={`sticky top-0 flex max-h-screen w-88 shrink-0 flex-col gap-3 self-start overflow-y-auto px-0.5 pt-2 pb-4 transition-opacity duration-300 ease-out motion-reduce:transition-none ${open ? 'opacity-100' : 'opacity-0'}`}
      >
        {parts}
      </aside>
    </div>
  )
}
