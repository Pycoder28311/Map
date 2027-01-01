// New note in the closed sidebar: the note's icon (Lucide's sticky-note) with a small + in place of its bottom right corner. In the
// text's colour, drawn as the sidebar's thin + and arrows
export default function NoteAddIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v4" />
      <path d="M15 3v4a2 2 0 0 0 2 2h4" />
      <path d="M18 15v6M15 18h6" />
    </svg>
  )
}
