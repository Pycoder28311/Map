// Create layout in the closed sidebar, where its words are not shown: the layout's icon (Lucide's layout-template) with a small + in
// place of its bottom right part. In the text's colour
export default function LayoutAddIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <rect x="3" y="3" width="18" height="7" rx="1" />
      <rect x="3" y="14" width="9" height="7" rx="1" />
      <path d="M18.5 14.5v6M15.5 17.5h6" />
    </svg>
  )
}
