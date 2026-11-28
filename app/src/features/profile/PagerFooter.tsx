import { LuChevronLeft, LuChevronRight } from 'react-icons/lu'
import Button from '../../components/ui/buttons/Button'

type Props = { index: number; hasPrevious: boolean; hasNext: boolean; loading?: boolean; onPrevious: () => void; onNext: () => void; label: string }

/** ‹ Previous · the page's number · Next › under a profile list (docs/plans/42); nothing when the list has one page */
export default function PagerFooter({ index, hasPrevious, hasNext, loading = false, onPrevious, onNext, label }: Props) {
  if (!hasPrevious && !hasNext) return null
  return (
    <nav aria-label={`${label} pages`} className="flex items-center justify-center gap-4">
      <Button variant="underline" size="sm" icon={LuChevronLeft} disabled={!hasPrevious || loading} onClick={onPrevious}>
        Previous
      </Button>
      <span className="min-w-6 text-center text-small text-fg-muted tabular-nums" aria-live="polite">
        {index + 1}
      </span>
      <Button variant="underline" size="sm" iconRight={LuChevronRight} disabled={!hasNext || loading} onClick={onNext}>
        Next
      </Button>
    </nav>
  )
}
