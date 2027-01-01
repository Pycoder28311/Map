// A folder's icon, our own: Lucide's closed folder (so it sits with the other icons: 24 grid, round 2px strokes) with a clasp hanging
// from its lid. In the text's colour
export default function ClaspFolderIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
      <path d="M2 10h20" />
      <path d="M10 10v3a2 2 0 0 0 4 0v-3" />
    </svg>
  )
}
