// The id rewriting of the move to database v2 (docs/plans/48), on the old formats: panel keys, article links, image addresses, rich
// text as the server stored it, Info box and autolinker JSON, and board files
import { decodeBoard, encodeBoard } from '@map/shared/board/boardCodec'
import { POINT_DEFAULT } from '@map/shared/board/pointLabels'
import { DEFAULT_STYLE } from '@map/shared/board/style'
import type { Board, BoardObject } from '@map/shared/board/types'
import { describe, expect, it } from 'vitest'
import { ID_TABLES, Rewriter, type IdTable } from './rewrite'

const OLD_IMAGES = 'https://images.example.com/map/img/'
const FILES = 'https://map.example.com/api/files/'
const IMG = '0f8fad5b-d9cb-469f-a165-70867728950e'
const NEW_FILE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function rewriter() {
  const ids = Object.fromEntries(ID_TABLES.map((t) => [t, new Map<number, string>()])) as Record<IdTable, Map<number, string>>
  ids.articles.set(5, uuid(5))
  ids.notes.set(7, uuid(7))
  ids.projects.set(3, uuid(3))
  ids.maps.set(9, uuid(9))
  ids.messages.set(12, uuid(12))
  return new Rewriter({
    ids,
    images: new Map([[`${OLD_IMAGES}${IMG}.jpg`, `${FILES}${NEW_FILE}.jpg`]]),
    oldImagesBase: OLD_IMAGES,
    newImagesBase: FILES,
    siteOrigins: ['https://map.example.com'],
  })
}

describe('rewriting old ids (database v2)', () => {
  it('panel keys: rows get their new id; other panels and missing rows stay', () => {
    const r = rewriter()
    expect(r.panelKey('note:7', 'x')).toBe(`note:${uuid(7)}`)
    expect(r.panelKey('dashboard', 'x')).toBe('dashboard')
    expect(r.panelKey('person:abc', 'x')).toBe('person:abc')
    expect(r.panelKey('', 'x')).toBe('')
    expect(r.issues).toEqual([])
    expect(r.panelKey('note:8', 'layout 1')).toBe('note:8')
    expect(r.issues).toEqual([{ where: 'layout 1', what: 'panel note:8: no such row, kept as it was' }])
  })

  it('article links: object and message ids change, every other value stays', () => {
    const r = rewriter()
    expect(r.href('#mapl:k=object&ty=article&id=5&a=r1&t=Athens', 'x')).toBe(`#mapl:k=object&ty=article&id=${uuid(5)}&a=r1&t=Athens`)
    expect(r.href('#mapl:k=msg&id=12', 'x')).toBe(`#mapl:k=msg&id=${uuid(12)}`)
    // no id inside: untouched, byte for byte
    for (const href of ['#mapl:k=url&u=https%3A%2F%2Fexample.com', '#mapl:k=anchor&id=a1b2c3d4', '#mapl:k=msg&ti=Old&c=text', '#mapl:k=person&p=user-1', '#mapl:k=jump&to=a%3Ax1'])
      expect(r.href(href, 'x')).toBe(href)
    expect(r.issues).toEqual([])
    expect(r.href('#mapl:k=object&ty=map&id=4', 'x')).toBe('#mapl:k=object&ty=map&id=4')
    expect(r.issues).toHaveLength(1)
  })

  it("a link to one of the site's workspace pages: its panel keys", () => {
    const r = rewriter()
    const href = `#mapl:k=project-url&u=${encodeURIComponent('https://map.example.com/workspace?layout=2-cols&panels=project:3,dashboard')}`
    const out = new URLSearchParams(r.href(href, 'x').slice('#mapl:'.length)).get('u')!
    expect(new URL(out).searchParams.get('panels')).toBe(`project:${uuid(3)},dashboard`)
    const other = `#mapl:k=project-url&u=${encodeURIComponent('https://other.example.com/workspace?panels=project:3')}`
    expect(r.href(other, 'x')).toBe(other)
  })

  it('rich text as the server stored it: links and images rewritten, the result is what the sanitizer keeps', () => {
    const r = rewriter()
    const old =
      `<p>See <a href="#mapl:k=object&amp;ty=article&amp;id=5" target="_blank" rel="noopener noreferrer nofollow">Athens</a> ` +
      `<img src="${OLD_IMAGES}${IMG}.jpg" alt="x"> <a href="#mapl:k=msg&amp;id=12" target="_blank" rel="noopener noreferrer nofollow">m</a></p>`
    expect(r.html(old, 'note 1')).toBe(
      `<p>See <a href="#mapl:k=object&amp;ty=article&amp;id=${uuid(5)}" target="_blank" rel="noopener noreferrer nofollow">Athens</a> ` +
        `<img src="${FILES}${NEW_FILE}.jpg" alt="x"> <a href="#mapl:k=msg&amp;id=${uuid(12)}" target="_blank" rel="noopener noreferrer nofollow">m</a></p>`,
    )
    expect(r.issues).toEqual([])
  })

  it('an old image with no file is dropped and reported; an image from elsewhere was never kept', () => {
    const r = rewriter()
    const gone = `<p>a<img src="${OLD_IMAGES}11111111-1111-4111-8111-111111111111.png" alt=""></p>`
    expect(r.html(gone, 'article 2')).toBe('<p>a</p>')
    expect(r.issues.map((i) => i.what)).toEqual([`image ${OLD_IMAGES}11111111-1111-4111-8111-111111111111.png: no such file, dropped`])
  })

  it('Info box and autolinker JSON: pictures and links', () => {
    const r = rewriter()
    const infobox = {
      image: `${OLD_IMAGES}${IMG}.jpg`,
      banner: null,
      name: 'Athens',
      rows: [
        { id: 'r1', label: 'Site', kind: 'link', text: 'w', url: 'https://en.wikipedia.org/wiki/Athens' },
        { id: 'r2', label: 'Photo', kind: 'image', image: `${OLD_IMAGES}${IMG}.jpg` },
      ],
    }
    expect(r.json(infobox, 'x')).toEqual({
      ...infobox,
      image: `${FILES}${NEW_FILE}.jpg`,
      rows: [infobox.rows[0], { ...infobox.rows[1], image: `${FILES}${NEW_FILE}.jpg` }],
    })
    const autolinkers = [{ id: 'r1', phrases: ['Athens'], link: '#mapl:k=object&ty=article&id=5', by: 'user-1' }]
    expect(r.json(autolinkers, 'x')).toEqual([{ ...autolinkers[0], link: `#mapl:k=object&ty=article&id=${uuid(5)}` }])
    expect(r.issues).toEqual([])
  })

  it('a board file: refs, sidebar links, node articles and the background; node ids and board links stay (version 2 → 3)', () => {
    const r = rewriter()
    const base = { layer: 1, name: '' }
    const line = {
      ...base,
      id: 1,
      kind: 'line',
      style: DEFAULT_STYLE,
      points: [{ x: 0, y: 0 }, { x: 5, y: 5 }],
      links: [{ to: 'board', id: 2 }, { to: 'sidebar', id: 'article:5' }],
      ref: { type: 'articles', id: 5 },
      articleText: '<p><a href="#mapl:k=object&amp;ty=project&amp;id=3" target="_blank" rel="noopener noreferrer nofollow">p</a></p>',
    } as unknown as BoardObject
    const old: Board = { nextId: 3, objects: [line], background: `${OLD_IMAGES}${IMG}.jpg` }
    // what the file in R2 holds today: version 2
    const bytes = encodeBoard(old, 2)
    expect(bytes[0]).toBe(2)
    const next = r.board(decodeBoard(bytes), 'map 9')
    const v3 = decodeBoard(encodeBoard(next, 3))
    const node = v3.objects[0] as BoardObject & { articleText: string }
    expect(node.id).toBe(1)
    expect(node.ref).toEqual({ type: 'articles', id: uuid(5) })
    expect(node.links).toEqual([{ to: 'board', id: 2 }, { to: 'sidebar', id: `article:${uuid(5)}` }])
    expect(node.articleText).toContain(`id=${uuid(3)}`)
    expect(v3.background).toBe(`${FILES}${NEW_FILE}.jpg`)
    expect(r.issues).toEqual([])
  })

  it('a ref to an article that is gone is removed and reported', () => {
    const r = rewriter()
    const point = { layer: 1, name: '', id: 4, kind: 'point', anchor: { x: 0, y: 0 }, ...POINT_DEFAULT, links: [], ref: { type: 'articles', id: 99 } } as unknown as BoardObject
    expect(r.board({ nextId: 5, objects: [point] }, 'map 1').objects[0]).not.toHaveProperty('ref')
    expect(r.issues).toHaveLength(1)
  })

  it('id(): 0 and empty are "none" (a map that is not a branch), a missing row is reported', () => {
    const r = rewriter()
    expect(r.id('maps', 0, 'x')).toBeNull()
    expect(r.id('maps', 9, 'x')).toBe(uuid(9))
    expect(r.issues).toEqual([])
    expect(r.id('maps', 10, 'maps 1 forked_from')).toBeNull()
    expect(r.issues).toHaveLength(1)
  })
})
