import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { texts } from '../../../lib/texts'
import InputBox from './InputBox'

type Props = {
  label: string
  /** How many digits, a small square box each */
  length: number
  /** The digits typed so far, joined: complete once it is `length` long */
  onChange: (code: string) => void
  autoFocus?: boolean
}

/** A code typed one digit per box: typing goes on to the next box, Backspace to the one before; a pasted or autofilled code fills them all */
export default function CodeField({ label, length, onChange, autoFocus }: Props) {
  const id = useId()
  const row = useRef<HTMLDivElement>(null)
  const [digits, setDigits] = useState<string[]>(() => Array<string>(length).fill(''))

  const focus = (i: number) => row.current?.querySelectorAll('input')[Math.max(0, Math.min(length - 1, i))]?.focus()

  /** Puts `typed` (none: empties the box) in the boxes from `at` on, and goes to the box after it */
  function put(at: number, typed: string) {
    const from = typed.length >= length ? 0 : at // a whole code fills them all, whichever box it was pasted in
    const next = [...digits]
    if (typed) [...typed].slice(0, length - from).forEach((d, i) => (next[from + i] = d))
    else next[at] = ''
    setDigits(next)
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
      <div ref={row} className="flex items-center justify-between gap-sm">
        {digits.map((digit, i) => (
          <InputBox key={i} as="span" row={false} className="block aspect-square min-w-0 max-w-(--field-h) flex-1">
            <input
              aria-label={texts.emailCode.digit(i + 1, length)}
              value={digit}
              onChange={(e) => onInput(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onFocus={(e) => e.target.select()}
              inputMode="numeric"
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              autoFocus={autoFocus && i === 0}
              className="size-full bg-transparent text-center text-heading outline-none"
            />
          </InputBox>
        ))}
      </div>
    </div>
  )
}
