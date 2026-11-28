import { useEffect, useRef, useState } from 'react'
import Button from '../../components/ui/buttons/Button'
import { useMediaQuery } from '../../lib/useMediaQuery'

export type BarSection = { id: string; label: string }

const SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown'] as const

/**
 * The profile's section bar (docs/plans/42): a button for each section, on the banner's bottom edge; it stays at the top of the page once
 * the banner has scrolled away (sticky, with a background then). A click scrolls to the section (the sections leave room for the bar:
 * scroll-margin-top); the section in view is marked (aria-current). On phones it scrolls sideways
 */
export default function SectionBar({ sections }: { sections: BarSection[] }) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [current, setCurrent] = useState(sections[0]?.id)
  const [stuck, setStuck] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLElement>(null)
  // The section clicked last: it stays marked until the reader scrolls themselves (the last sections may never reach the top: the page
  // ends first)
  const clicked = useRef<string | null>(null)
  const ids = sections.map((s) => s.id).join(',')

  // Stuck: the line just above the bar has left the page
  useEffect(() => {
    const line = sentinel.current
    if (!line) return
    const watcher = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting))
    watcher.observe(line)
    return () => watcher.disconnect()
  }, [])

  // The section in view: the last one whose top has reached the bar
  useEffect(() => {
    const scroller = sentinel.current?.closest('main')
    if (!scroller) return
    const update = () => {
      if (clicked.current) return
      const under = bar.current?.getBoundingClientRect().bottom ?? 0
      let found = ids.split(',')[0]
      for (const id of ids.split(',')) {
        const top = document.getElementById(id)?.getBoundingClientRect().top
        if (top !== undefined && top <= under + 24) found = id
      }
      setCurrent(found)
    }
    const release = () => {
      clicked.current = null
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    for (const type of SCROLL_EVENTS) scroller.addEventListener(type, release, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', update)
      for (const type of SCROLL_EVENTS) scroller.removeEventListener(type, release)
    }
  }, [ids])

  const go = (id: string) => {
    clicked.current = id
    setCurrent(id)
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <>
      <div ref={sentinel} aria-hidden className="h-0" />
      <nav ref={bar} aria-label="Profile sections" data-stuck={stuck} className="ui-section-bar sticky top-0 z-20 -mt-6 transition-[background-color,box-shadow]">
        <div className="mx-auto flex max-w-[56rem] gap-2 overflow-x-auto px-4 py-1.5 sm:px-6">
          {sections.map((s) => (
            <Button key={s.id} variant="secondary" size="sm" className="shrink-0" aria-current={current === s.id ? 'location' : undefined} onClick={() => go(s.id)}>
              {s.label}
            </Button>
          ))}
        </div>
      </nav>
    </>
  )
}
