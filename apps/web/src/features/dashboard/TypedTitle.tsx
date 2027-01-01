import { useEffect, useState } from 'react'
import { useAppeared } from '../../components/ui/loading/Loading'

/** Between two letters (ms; with the pause, "Build Something Great" takes 2s), before the first one, and how long the cursor stays after the last */
const LETTER_MS = 90
const START_MS = 400
const CURSOR_AFTER_MS = 1500
/** A second thought: how long it waits before erasing the slip, and then before typing the right end */
const NOTICE_MS = 650
const RETYPE_MS = 250
/** A small hesitation, as a person typing: after this share of the letters, this much longer */
const PAUSE_AT = 2 / 5
const PAUSE_MS = 290

/** Where, down the letter's box (1em tall), the dot of the calligraphic "i" is parted from its stem */
const DOT_CUT = '0.36em'

/** An "i" whose dot can jump up and fall back: the letter drawn twice, one copy cut to its stem and one to its dot */
function HoppingI({ hop }: { hop: boolean }) {
  return (
    <span className="relative inline-block leading-none">
      <span className="inline-block" style={{ clipPath: `inset(${DOT_CUT} -0.1em -0.1em -0.1em)` }}>
        i
      </span>
      <span className={`absolute inset-0 ${hop ? 'animate-dot-hop' : ''}`} style={{ clipPath: `inset(-0.1em -0.1em calc(100% - ${DOT_CUT}) -0.1em)` }}>
        i
      </span>
    </span>
  )
}

// Typed once each time the app is opened: coming back to the Dashboard shows the phrase at once
let typed = false

/** What is on screen, one step at a time: the letters in turn; with a `slip`, the slip typed for the last letter, erased, then corrected */
function framesOf(text: string, slip?: string) {
  const letters = (s: string) => Array.from({ length: s.length + 1 }, (_, i) => s.slice(0, i))
  if (!slip) return letters(text)
  const stem = text.slice(0, -1)
  return [...letters(stem + slip), stem, text]
}

/**
 * A heading typed out letter by letter behind a blinking cursor; `slip`: typed in place of the last letter first, then erased and
 * corrected. The whole phrase's room is taken from the start, so it stays put while it types. Screen readers get the
 * whole phrase; with reduced motion it just shows
 */
export default function TypedTitle({ text, slip, className = '' }: { text: string; slip?: string; className?: string }) {
  const frames = framesOf(text, slip)
  const last = frames.length - 1
  const [skip] = useState(() => typed || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [step, setStep] = useState(skip ? last : 0)
  const [cursor, setCursor] = useState(!skip)
  // typing starts once the page is loaded and seen
  const appeared = useAppeared()
  const pauseStep = Math.round(text.length * PAUSE_AT)
  // how long the next step takes: the slip stays a moment before it is erased
  const delay = step === last ? CURSOR_AFTER_MS : step === 0 ? START_MS : slip && step === last - 2 ? NOTICE_MS : slip && step === last - 1 ? RETYPE_MS : step === pauseStep ? PAUSE_MS : LETTER_MS

  useEffect(() => {
    if (!cursor || !appeared) return
    const timer = setTimeout(() => {
      if (step < last) return setStep(step + 1)
      typed = true
      setCursor(false)
    }, delay)
    return () => clearTimeout(timer)
  }, [step, last, cursor, delay, appeared])

  const shown = frames[step]
  const done = step === last
  // the first word, set apart: it lights up as the phrase is finished (not when the phrase just shows)
  const first = text.split(' ')[0].length
  const word = shown.slice(0, first)
  const i = word.indexOf('i')

  return (
    <h1 aria-label={text} className={className}>
      {/* As wide as the finished phrase (unseen), which is what is centred: typing starts at its left edge and ends centred. The typing
          lies over it, with a little room to its right for the wider slip */}
      <span aria-hidden className="relative inline-block">
        <span className="invisible">{text}</span>
        <span className="absolute top-0 -right-[0.5em] left-0 text-left">
        <span className="relative isolate">
          {/* the gold light behind the word, as the phrase is finished: wider than the word, fading out to nothing */}
          {done && !skip && (
            <span className="pointer-events-none absolute -inset-x-[0.25em] -inset-y-[0.1em] -z-10 animate-word-light bg-[radial-gradient(closest-side,rgb(255_205_90/0.34),rgb(255_195_70/0.16)_55%,transparent)]" />
          )}
          {i < 0 ? (
            word
          ) : (
            <>
              {word.slice(0, i)}
              <HoppingI hop={done && !skip} />
              {word.slice(i + 1)}
            </>
          )}
        </span>
        {shown.slice(first)}
        {/* takes no width, so the phrase stays put as the cursor goes along it */}
        <span className="relative">{cursor && <span className={`absolute inset-y-[0.1em] left-0 w-0.5 bg-current ${done ? 'animate-cursor-blink-once' : ''}`} />}</span>
        </span>
      </span>
    </h1>
  )
}
