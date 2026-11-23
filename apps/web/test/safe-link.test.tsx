import { safeUrlSchema } from '@backendformat/shared'
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SafeLink } from '../src/components/SafeLink'
import { safeHref } from '../src/lib/safe-url'
import { renderWithProviders } from './render'

const BAD = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  ' javascript:alert(1)',
  'data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
  'file:///etc/passwd',
  '//evil.example',
  '/\\evil.example',
  'https://user:pass@example.com',
  'example.com',
  'https://',
  `https://example.com/${'a'.repeat(2001)}`,
]

describe('safeUrlSchema (the shared rule: API and forms)', () => {
  it('accepts https and http addresses (trimmed)', () => {
    expect(safeUrlSchema.parse('  https://example.com/a?b=1#c ')).toBe('https://example.com/a?b=1#c')
    expect(safeUrlSchema.safeParse('http://example.com').success).toBe(true)
  })
  it.each(BAD)('refuses %s', (url) => {
    expect(safeUrlSchema.safeParse(url).success).toBe(false)
  })
})

describe('safeHref (checked again when showing)', () => {
  it('this site → internal, other sites → external, anything else → null', () => {
    expect(safeHref('/demo/notes?x=1')).toEqual({ kind: 'internal', path: '/demo/notes?x=1' })
    expect(safeHref(`${window.location.origin}/demo`)).toEqual({ kind: 'internal', path: '/demo' })
    expect(safeHref('https://example.com/x')).toEqual({ kind: 'external', href: 'https://example.com/x' })
    for (const bad of BAD) expect(safeHref(bad)).toBeNull()
    expect(safeHref(null)).toBeNull()
    expect(safeHref({ toString: () => 'https://x.example' })).toBeNull()
  })
})

describe('<SafeLink>', () => {
  it('external: a new-tab link without access to this page', () => {
    renderWithProviders(<SafeLink href="https://example.com" />)
    const a = screen.getByRole('link', { name: /example\.com/ })
    expect(a.getAttribute('href')).toBe('https://example.com/')
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer nofollow')
  })
  it('internal: a router link', () => {
    renderWithProviders(<SafeLink href="/demo/notes">Notes</SafeLink>)
    expect(screen.getByRole('link', { name: 'Notes' }).getAttribute('href')).toBe('/demo/notes')
    expect(screen.getByRole('link', { name: 'Notes' }).getAttribute('target')).toBeNull()
  })
  it.each(BAD)('unsafe %s: text only, never a link', (url) => {
    const { container } = renderWithProviders(<SafeLink href={url} />)
    expect(container.querySelector('a[href^="javascript"], a[href^="data"], a[href^="vbscript"], a[href^="file"]')).toBeNull()
    expect(screen.queryAllByRole('link').filter((l) => l.textContent !== 'Elsewhere')).toHaveLength(0)
  })
})
