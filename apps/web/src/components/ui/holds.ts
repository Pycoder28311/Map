/**
 * Marks every element that holds an open popover (`data-holds-popover`) or the keyboard's focus (`data-holds-focus`), for the classes
 * `group-data-holds-popover/x:` and `group-data-holds-focus/x:`. Use these, never Tailwind's `group-has-*` / `peer-has-*`: one such rule
 * anywhere makes the browser restyle the whole page on every frame of an animation (the sidebar opening over the Dashboard lagged:
 * style work about 8 times as much). Marked when something opens, closes or gets the focus; installed once (main.tsx)
 */
export function installHolds() {
  const marked = { 'data-holds-popover': new Set<Element>(), 'data-holds-focus': new Set<Element>() }

  const mark = (name: keyof typeof marked, inside: Iterable<Element>) => {
    const next = new Set<Element>()
    for (const el of inside) for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) next.add(p)
    for (const el of marked[name]) if (!next.has(el)) el.removeAttribute(name)
    for (const el of next) if (!marked[name].has(el)) el.setAttribute(name, '')
    marked[name] = next
  }

  const sync = () => {
    mark('data-holds-popover', document.querySelectorAll(':popover-open'))
    const focused = document.activeElement
    mark('data-holds-focus', focused?.matches(':focus-visible') ? [focused] : [])
  }

  // (capture: toggle does not bubble. pointerdown: also clears what a popover or a focused element removed from the page left behind)
  for (const type of ['toggle', 'focusin', 'pointerdown']) document.addEventListener(type, sync, true)
  document.addEventListener('focusout', () => queueMicrotask(sync), true)
}
