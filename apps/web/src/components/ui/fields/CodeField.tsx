import { Fragment, useId, useRef, useState, type KeyboardEvent } from 'react'
import { texts } from '../../../lib/texts'
import CodeSpark from './CodeSpark'
import InputBox from './InputBox'

type Props = {
  label: string
  /** How many digits, a small square box each */
  length: number
  /** The digits typed so far, joined: complete once it is `length` long */
  onChange: (code: string) => void
  autoFocus?: boolean
  /** The code is being checked: light flows through the boxes, again and again (features/auth/codeFlow.ts: one pass) */
  flowing?: boolean
}

/** A pasted code strikes box after box, this far apart (ms) */
const STRIKE_STEP = 70

/** A code typed one digit per box: typing goes on to the next box, Backspace to the one before; a pasted or autofilled code fills them all.
 *  Lightning joins the boxes that are filled (CodeSpark; styles/codeField.css). Two halves: the middle gap is wider */
export default function CodeField({ label, length, onChange, autoFocus, flowing = false }: Props) {
  const id = useId()
  const row = useRef<HTMLDivElement>(null)
  const [digits, setDigits] = useState<string[]>(() => Array<string>(length).fill(''))
  /** For each box, how many times it was typed in (each strikes anew) and when its lightning comes (ms) */
  const [strikes, setStrikes] = useState(() => Array.from({ length }, () => ({ times: 0, delay: 0 })))

  const focus = (i: number) => row.current?.querySelectorAll('input')[Math.max(0, Math.min(length - 1, i))]?.focus()

  /** Puts `typed` (none: empties the box) in the boxes from `at` on, and goes to the box after it */
  function put(at: number, typed: string) {
    const from = typed.length >= length ? 0 : at // a whole code fills them all, whichever box it was pasted in
    const next = [...digits]
    if (typed) [...typed].slice(0, length - from).forEach((d, i) => (next[from + i] = d))
    else next[at] = ''
    setDigits(next)
    const last = Math.min(length, from + typed.length)
    setStrikes(strikes.map((s, i) => (i >= from && i < last ? { times: s.times + 1, delay: (i - from) * STRIKE_STEP } : s)))
    onChange(next.join(''))
    if (typed) focus(from + typed.length)
  }

  function onInput(i: number, value: string) {
    const typed = value.replace(/\D/g, '')
    if (value && !typed) return // not a digit
    // typed beside the box's digit instead of over it: the new one replaces it
    put(i, digits[i] && typed.length === 2 ? typed.replace(digits[i], '') : typed)
  }

  function onKeyDown(e: KeyboardEvent, i: number) {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      e.preventDefault()
      put(i - 1, '')
      focus(i - 1)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      focus(i + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  }

  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} className="text-small text-fg-muted">
        {label}
      </span>
      <div ref={row} data-flowing={flowing || undefined} className="code-row flex items-center">
        {digits.map((digit, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <CodeSpark
                // struck again when either of its boxes is typed in
                key={`${strikes[i - 1]!.times} ${strikes[i]!.times}`}
                on={!!digits[i - 1] && !!digit}
                wide={i === length / 2}
                delay={strikes[i]!.delay}
                place={2 * i - 1}
              />
            )}
            <InputBox
              as="span"
              row={false}
              data-filled={digit ? '' : undefined}
              style={{ ['--place' as string]: 2 * i }}
              className="code-box relative block aspect-square min-w-0 flex-[0_1_var(--field-h)]"
            >
              <input
                aria-label={texts.emailCode.digit(i + 1, length)}
                value={digit}
                onChange={(e) => onInput(i, e.target.value)}
                onKeyDown={(e) => onKeyDown(e, i)}
                onFocus={(e) => e.target.select()}
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                autoFocus={autoFocus && i === 0}
                className="relative z-1 size-full bg-transparent text-center text-heading outline-none"
              />
            </InputBox>
          </Fragment>
        ))}
      </div>
    </div>
  )
}
