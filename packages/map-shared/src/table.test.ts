import { describe, expect, expectTypeOf, it } from 'vitest'
import { DATA, TABLE_NAMES, type Filter, type Input, type Item, type ListItem } from './data.config'
import { field } from './fields'
import { defineTables, kebabCase, matchesFilter, snakeCase } from './table'

describe('field kinds', () => {
  it('trims and limits a text field', () => {
    expect(field.text(5).zod.parse('  abc  ')).toBe('abc')
    expect(field.text(5).zod.safeParse('abcdef').success).toBe(false)
  })
  it('keeps the lines of a plain text field', () => {
    expect(field.plainText(20).zod.parse(' a\nb ')).toBe(' a\nb ')
    expect(field.plainText(3).zod.safeParse('abcd').success).toBe(false)
  })
  it('cleans a rich text field', () => {
    expect(field.richText().zod.parse('<p onclick="x()">hi</p><script>x</script>')).toBe('<p>hi</p>')
  })
  it('limits numbers and takes booleans', () => {
    expect(field.int({ min: 1, max: 3 }).zod.safeParse(4).success).toBe(false)
    expect(field.int({ min: 1, max: 3 }).default).toBe(1)
    expect(field.bool().zod.parse(true)).toBe(true)
  })
})

describe('names', () => {
  it('derives the database and API names from the config key', () => {
    expect(snakeCase('objectCards')).toBe('object_cards')
    expect(kebabCase('objectCards')).toBe('object-cards')
    expect(DATA.articles).toMatchObject({ name: 'articles', tableName: 'articles', path: 'articles' })
    expect(TABLE_NAMES).toEqual(['projects', 'notes', 'folders', 'articles', 'maps', 'layouts'])
  })
  it('filters by parent where the table has a link, unless it says otherwise', () => {
    expect(DATA.folders.listFilters).toEqual(['archived', 'link'])
    expect(DATA.projects.listFilters).toEqual(['archived'])
    expect(DATA.notes.listFilters).toEqual(['archived', 'link'])
  })
})

describe('input', () => {
  it('needs one of requireOneOf', () => {
    expect(DATA.notes.input.safeParse({}).success).toBe(false)
    expect(DATA.notes.input.safeParse({ title: '  ' }).success).toBe(false)
    expect(DATA.notes.input.safeParse({ title: 'x' }).success).toBe(true)
    expect(DATA.folders.input.safeParse({ description: 'only text' }).success).toBe(false)
  })
  it('keeps only known fields and cleans rich text', () => {
    const parsed = DATA.articles.input.parse({ title: 't', content: '<p>a</p><script>x</script>', userId: 'me', preview: 'x', id: 3 })
    expect(parsed).toEqual({ title: 't', content: '<p>a</p>' })
  })
  it('takes the order fields and archived', () => {
    expect(DATA.projects.input.parse({ title: 't', pinned: true, position: 'a5', archived: false })).toEqual({ title: 't', pinned: true, position: 'a5', archived: false })
    expect(DATA.projects.input.safeParse({ title: 't', position: 5 }).success).toBe(false)
    expect(DATA.projects.input.safeParse({ title: 't', position: 'not a key' }).success).toBe(false)
  })
  it('takes one parent at most, by its id column', () => {
    expect(DATA.folders.input.safeParse({ title: 't', projectId: 'a1b2c3d4-0000-4000-8000-000000000001' }).success).toBe(true)
    expect(DATA.folders.input.safeParse({ title: 't', projectId: null, folderId: null }).success).toBe(true)
    expect(DATA.folders.input.safeParse({ title: 't', projectId: 'a1b2c3d4-0000-4000-8000-000000000001', folderId: 'a1b2c3d4-0000-4000-8000-000000000002' }).success).toBe(false)
    expect(DATA.folders.input.safeParse({ title: 't', projectId: 5 }).success).toBe(false)
    // A table without a link drops the fields
    expect(DATA.projects.input.parse({ title: 't', projectId: 'a1b2c3d4-0000-4000-8000-000000000001' })).toEqual({ title: 't' })
  })
  it('lets an update change any field', () => {
    expect(DATA.notes.update.safeParse({}).success).toBe(true)
    expect(DATA.notes.update.safeParse({ title: '' }).success).toBe(true)
    expect(DATA.notes.update.safeParse({ folderId: 'a1b2c3d4-0000-4000-8000-000000000002' }).success).toBe(true)
  })
})

describe('filter', () => {
  it('lists the live items by default, the Trash on request', () => {
    expect(DATA.projects.filter.parse({})).toEqual({ archived: false })
    expect(DATA.projects.filter.parse({ archived: 'true' })).toEqual({ archived: true })
  })
  it('filters a linked table by one parent', () => {
    expect(DATA.folders.filter.parse({ projectId: 'a1b2c3d4-0000-4000-8000-000000000001' })).toEqual({ archived: false, projectId: 'a1b2c3d4-0000-4000-8000-000000000001' })
    expect(DATA.folders.filter.safeParse({ projectId: '5' }).success).toBe(false)
  })
})

describe('attach (docs/plans/38)', () => {
  it('a note is attached to one map (or a node of it) or one article: the three fields together', () => {
    const ok = (v: object) => DATA.notes.update.safeParse(v).success
    expect(ok({ attachedMapId: 'a1b2c3d4-0000-4000-8000-000000000001', attachedArticleId: null, attachedNode: 7 })).toBe(true)
    expect(ok({ attachedMapId: 'a1b2c3d4-0000-4000-8000-000000000001', attachedArticleId: null, attachedNode: null })).toBe(true)
    expect(ok({ attachedMapId: null, attachedArticleId: 'a1b2c3d4-0000-4000-8000-000000000001', attachedNode: null })).toBe(true)
    expect(ok({ attachedMapId: null, attachedArticleId: null, attachedNode: null })).toBe(true)
    expect(ok({ attachedMapId: null, attachedArticleId: 'a1b2c3d4-0000-4000-8000-000000000001', attachedNode: 7 })).toBe(false)
    expect(ok({ attachedMapId: 'a1b2c3d4-0000-4000-8000-000000000001', attachedArticleId: 'a1b2c3d4-0000-4000-8000-000000000002', attachedNode: null })).toBe(false)
    expect(ok({ attachedMapId: 'a1b2c3d4-0000-4000-8000-000000000001' })).toBe(false)
    // Only notes have it
    expect(DATA.articles.input.parse({ title: 't', attachedMapId: 'a1b2c3d4-0000-4000-8000-000000000001', attachedArticleId: null, attachedNode: null })).toEqual({ title: 't' })
  })
})

describe('matchesFilter', () => {
  const item = { archived: false, projectId: null, folderId: null }
  it('matches every given value; null = none', () => {
    expect(matchesFilter({ archived: false }, item)).toBe(true)
    expect(matchesFilter({ archived: true }, item)).toBe(false)
    expect(matchesFilter({ archived: false, folderId: null }, item)).toBe(true)
    expect(matchesFilter({ archived: false, folderId: null }, { ...item, folderId: 'a1b2c3d4-0000-4000-8000-000000000002' })).toBe(false)
    expect(matchesFilter({ folderId: 'a1b2c3d4-0000-4000-8000-000000000002' }, { ...item, folderId: 'a1b2c3d4-0000-4000-8000-000000000002' })).toBe(true)
    expect(matchesFilter({ folderId: undefined }, item)).toBe(true)
  })
})

describe('types', () => {
  it('derives each table\'s item, list item, input and filter', () => {
    expectTypeOf<Item<'folders'>>().toMatchTypeOf<{ id: string; title: string; description: string; pinned: boolean; position: string; projectId: string | null; folderId: string | null }>()
    expectTypeOf<Item<'folders'>>().not.toHaveProperty('preview')
    expectTypeOf<Item<'articles'>>().toHaveProperty('content')
    expectTypeOf<ListItem<'articles'>>().not.toHaveProperty('content')
    expectTypeOf<ListItem<'articles'>>().toHaveProperty('preview')
    expectTypeOf<Item<'projects'>>().not.toHaveProperty('projectId')
    expectTypeOf<Item<'notes'>>().toMatchTypeOf<{ attachedMapId: string | null; attachedArticleId: string | null; attachedNode: number | null }>()
    expectTypeOf<Input<'notes'>>().toMatchTypeOf<{ title?: string; folderId?: string | null }>()
    expectTypeOf<Filter<'folders'>>().toMatchTypeOf<{ archived: boolean; projectId?: string | null; folderId?: string | null }>()
  })
  it('works for any config', () => {
    const tables = defineTables({ tags: { access: 'owner', order: { pinned: false, position: false }, fields: { name: field.text(20) } } })
    expect(tables.tags.input.parse({ name: 'x' })).toEqual({ name: 'x' })
  })
})

describe('layouts', () => {
  const ok = { template: '3-left', splitX: 400, splitY: 600, splitX2: 0, splitY2: 0, panelA: 'note:5', panelB: 'article:12', panelC: 'dashboard', panelD: '' }
  it('takes a template, lines in thousandths and panes as panel keys', () => {
    expect(DATA.layouts.input.parse(ok)).toEqual(ok)
    expect(DATA.layouts.input.safeParse({ ...ok, splitX2: 700, panelB: '', panelC: '' }).success).toBe(true)
  })
  it('refuses a template, a line or a pane of another shape, and a layout without its first pane', () => {
    for (const bad of [{ template: '5' }, { splitX: 100 }, { splitX: 900 }, { splitY2: 900 }, { splitX: 0.5 }, { panelB: 'note 5' }, { panelB: 'note:' }, { panelB: 'Note:5' }]) {
      expect(DATA.layouts.input.safeParse({ ...ok, ...bad }).success).toBe(false)
    }
    expect(DATA.layouts.input.safeParse({ ...ok, panelA: '' }).success).toBe(false)
    expect(DATA.layouts.update.safeParse({ panelB: '' }).success).toBe(true)
  })
  it('is listed newest first, with no parent', () => {
    expect(DATA.layouts.order).toEqual({ pinned: false, position: false })
    expect(DATA.layouts.listFilters).toEqual(['archived'])
  })
})
