import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { safeHref } from '../lib/safe-url'

/**
 * A link from data (e.g. a note's `url`): a router link for this site, a new-tab link with
 * rel="noopener noreferrer nofollow" for other sites, and plain text for anything unsafe.
 * Never puts an unchecked value in href.
 */
export function SafeLink({ href, children }: { href: unknown; children?: ReactNode }) {
  const target = safeHref(href)
  const text = children ?? (typeof href === 'string' ? href : '')
  if (!target) return <span>{text}</span>
  if (target.kind === 'internal') return <Link to={target.path}>{text}</Link>
  return (
    <a href={target.href} target="_blank" rel="noopener noreferrer nofollow">
      {text} (opens in a new tab)
    </a>
  )
}
