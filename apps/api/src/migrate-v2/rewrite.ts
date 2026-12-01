// The id rewriting of the move to database v2 (docs/plans/48 §2, the inventory of docs/plans/43 §3): every place that holds an old
// number id or an old image address, rewritten to the new UUID or file address. Pure: the script (scripts/migrate-to-v2.ts) reads the
// old rows and files and gives them here; the tests (rewrite.test.ts) use the old formats as fixtures. Anything not understood is left
// as it was and recorded in `issues`, which the script's report lists.
import { sanitizeRichText } from '@map/shared'
import type { Board, BoardObject } from '@map/shared/board/types'
import { setRichTextImageBase } from '@map/shared/rich-text-policy'

/** Map's tables whose rows get a new id (the old names; `object_rights` becomes BackendFormat's `object_right`) */
export const ID_TABLES = [
  'projects',
  'notes',
  'folders',
  'articles',
  'maps',
  'layouts',
  'images',
  'object_rights',
  'follows',
  'invitations',
  'messages',
  'message_replies',
  'comments',
] as const
export type IdTable = (typeof ID_TABLES)[number]

/** A panel key's type → its table (resources.config.ts panelType). Other panels (dashboard, notes, a person…) hold no row id */
export const PANEL_TABLES: Record<string, IdTable> = {
  project: 'projects',
  note: 'notes',
  folder: 'folders',
  article: 'articles',
  map: 'maps',
  layout: 'layouts',
}
/** An object link's `ty` → its table (link-href.ts OBJECT_TYPES) */
const OBJECT_LINK_TABLES: Record<string, IdTable> = { article: 'articles', map: 'maps', folder: 'folders', project: 'projects' }
/** A board node's `ref.type` → its table (board/types.ts REF_TYPES; objectCards were removed in migration 0016) */
const REF_TABLES: Record<string, IdTable | undefined> = { articles: 'articles' }

export type Issue = { where: string; what: string }

export type RewriteOptions = {
  /** Old id → new id, per table */
  ids: Record<IdTable, Map<number, string>>
  /** Old image address (IMAGES_URL + the R2 key) → its new file address (filesUrl + fileKey) */
  images: Map<string, string>
  /** Where old images were (IMAGES_URL + '/' + IMAGES_FOLDER + '/'): an address there with no row is reported */
  oldImagesBase: string
  /** Where files are now (the public config's filesUrl + '/'): the rich-text sanitizer accepts images from here only */
  newImagesBase: string
  /** The site's own addresses (a "project-url" link to one of its workspace pages has panel keys in it) */
  siteOrigins: string[]
}

const NUMBER = /^[1-9]\d{0,14}$/
const LINK_PREFIX = '#mapl:'

export class Rewriter {
  readonly issues: Issue[] = []
  constructor(private readonly o: RewriteOptions) {}

  private issue(where: string, what: string) {
    this.issues.push({ where, what })
  }

  /** The new id of an old one (a number or its text); null and an issue when there is no such row */
  id(table: IdTable, old: number | string | null | undefined, where: string): string | null {
    if (old === null || old === undefined || old === '' || old === 0) return null
    const n = typeof old === 'number' ? old : NUMBER.test(old) ? Number(old) : NaN
    const found = Number.isFinite(n) ? this.o.ids[table].get(n) : undefined
    if (!found) this.issue(where, `${table} ${old} does not exist: the reference is cleared`)
    return found ?? null
  }

  /** A panel key (`note:5` → `note:<uuid>`). Keys without a row id stay; a row that is gone keeps its old key (it showed "not found" before too) */
  panelKey(key: string, where: string): string {
    const at = key.indexOf(':')
    if (at === -1) return key
    const type = key.slice(0, at)
    const old = key.slice(at + 1)
    const table = PANEL_TABLES[type]
    if (!table || !NUMBER.test(old)) return key
    const found = this.o.ids[table].get(Number(old))
    if (!found) {
      this.issue(where, `panel ${key}: no such row, kept as it was`)
      return key
    }
    return `${type}:${found}`
  }

  /**
   * An article link (`#mapl:k=…`, link-href.ts). Only the ids change: every other value and their order stay. A link to a row that is
   * gone keeps its old id (the app showed it as a missing object before, and still does)
   */
  href(href: string, where: string): string {
    if (!href.startsWith(LINK_PREFIX)) return href
    let p: URLSearchParams
    try {
      p = new URLSearchParams(href.slice(LINK_PREFIX.length))
    } catch {
      this.issue(where, 'link not understood (left as it was)')
      return href
    }
    const kind = p.get('k')
    const swap = (key: string, table: IdTable | undefined) => {
      const old = p.get(key) ?? ''
      if (!table || !NUMBER.test(old)) return false
      const found = this.o.ids[table].get(Number(old))
      if (!found) {
        this.issue(where, `link to ${table} ${old}: no such row, kept as it was`)
        return false
      }
      p.set(key, found)
      return true
    }
    let changed = false
    if (kind === 'object') changed = swap('id', OBJECT_LINK_TABLES[p.get('ty') ?? ''])
    else if (kind === 'msg') changed = swap('id', 'messages')
    else if (kind === 'project-url') {
      const url = p.get('u') ?? ''
      const next = this.siteUrl(url, where)
      if (next !== url) {
        p.set('u', next)
        changed = true
      }
    }
    return changed ? LINK_PREFIX + p.toString() : href
  }

  /** An address of one of the site's workspace pages: its panel keys rewritten (`?panels=project:5,map:3`) */
  siteUrl(url: string, where: string): string {
    let u: URL
    try {
      u = new URL(url)
    } catch {
      return url
    }
    if (!this.o.siteOrigins.includes(u.origin)) return url
    const panels = u.searchParams.get('panels')
    if (!panels) return url
    const next = panels
      .split(',')
      .map((key) => this.panelKey(decodeURIComponent(key), where))
      .join(',')
    if (next === panels) return url
    u.searchParams.set('panels', next)
    // (URLSearchParams writes `:` and `,` as %3A / %2C: the app reads both forms)
    return u.toString()
  }

  /** An image address: the new file's, or null (an issue) for an old one with no row. Other addresses are returned as they are */
  image(src: string, where: string): string | null {
    const moved = this.o.images.get(src)
    if (moved) return moved
    if (src.startsWith(this.o.oldImagesBase)) {
      this.issue(where, `image ${src}: no such file, dropped`)
      return null
    }
    return src
  }

  /**
   * Rich text (HTML as the server stored it: double-quoted attributes, `&amp;`). Links and image addresses are rewritten, then the
   * server's sanitizer runs with the new image base: the result is exactly what the server would store. When the sanitizer changes
   * anything else, that is an issue (the text is still stored as the sanitizer wrote it)
   */
  html(html: string, where: string): string {
    if (!html) return html
    const rewritten = html.replace(/\b(href|src)="([^"]*)"/g, (whole, attr: string, value: string) => {
      const raw = value.replace(/&amp;/g, '&')
      if (attr === 'href') {
        const next = this.href(raw, where)
        return next === raw ? whole : `href="${escapeAttr(next)}"`
      }
      const next = this.image(raw, where)
      return next === null ? 'src=""' : next === raw ? whole : `src="${escapeAttr(next)}"`
    })
    setRichTextImageBase(this.o.newImagesBase)
    try {
      const clean = sanitizeRichText(rewritten)
      // an image dropped above (src="") is removed by the sanitizer: expected, already reported
      if (clean !== rewritten.replace(EMPTY_IMAGE, '')) this.issue(where, 'the sanitizer changed more than the rewritten links and images')
      return clean
    } finally {
      setRichTextImageBase(null)
    }
  }

  /**
   * JSON of an article's Info box or autolinkers, or a board node's Info box: every string that is an `#mapl:` link or an image
   * address is rewritten (the shapes are infobox.ts and autolinkers.ts: their links and pictures are plain string values)
   */
  json<T>(value: T, where: string): T {
    const walk = (v: unknown): unknown => {
      if (typeof v === 'string') {
        if (v.startsWith(LINK_PREFIX)) return this.href(v, where)
        if (/^https?:\/\//.test(v)) return this.image(v, where)
        return v
      }
      if (Array.isArray(v)) return v.map(walk)
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
      return v
    }
    return walk(value) as T
  }

  /** A board: node refs, sidebar links, each node's article text and Info box, and the background. Node ids and board links stay */
  board(board: Board, where: string): Board {
    const objects = board.objects.map((o): BoardObject => {
      const at = `${where} node ${o.id}`
      const next: Record<string, unknown> = { ...o }
      if (o.ref) {
        const table = REF_TABLES[o.ref.type]
        if (!table) this.issue(at, `ref of type ${o.ref.type}: its table is gone, kept as it was`)
        else {
          const id = this.id(table, o.ref.id, at)
          if (id) next.ref = { type: o.ref.type, id }
          else delete next.ref
        }
      }
      next.links = o.links.map((l) => (l.to === 'sidebar' ? { ...l, id: this.panelKey(l.id, at) } : l))
      if ('articleText' in o && o.articleText) next.articleText = this.html(o.articleText, at)
      if ('infobox' in o && o.infobox) next.infobox = this.json(o.infobox, at)
      return next as BoardObject
    })
    const background = board.background ? this.image(board.background, `${where} background`) : undefined
    const { background: _old, ...rest } = board
    return { ...rest, objects, ...(background ? { background } : {}) }
  }
}

const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** An image whose address was dropped: the sanitizer removes the whole tag */
const EMPTY_IMAGE = /<img\b[^>]*\ssrc=""[^>]*>/g
