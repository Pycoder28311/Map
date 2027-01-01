// A project's icon, our own: a treasure chest, drawn like Lucide's icons (24 grid, round 2px strokes) so it sits with the others, with
// the same hanging clasp as the folder's (ClaspFolderIcon). In the text's colour
export default function ChestIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M3 10a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M3 11h18" />
      <path d="M10 11v2.5a2 2 0 0 0 4 0V11" />
    </svg>
  )
}
