import { DATA, FREE_PLAN } from '@map/shared'
import { describe, expect, it } from 'vitest'
import * as schema from '../../db/schema'
import { ownedRepo } from '../../lib/ownedRepo'
import { newUser, sqlite } from '../../lib/ownedRepo.suite'
import { usageOf } from './usage.repo'

const articles = ownedRepo(schema.articles, DATA.articles)
const notes = ownedRepo(schema.notes, DATA.notes)
const maps = ownedRepo(schema.maps, DATA.maps)

describe('usage', () => {
  it('counts my articles, maps and notes (the Trash too), and my map files and images in MB; nobody else\'s', async () => {
    const me = newUser()
    const other = newUser()
    expect(await usageOf(me)).toEqual({
      plan: 'free',
      items: [
        { key: 'articles', label: 'Articles', used: 0, limit: FREE_PLAN.articles },
        { key: 'maps', label: 'Maps', used: 0, limit: FREE_PLAN.maps },
        { key: 'notes', label: 'Notes', used: 0, limit: FREE_PLAN.notes },
        { key: 'storageMb', label: 'Storage', used: 0, limit: FREE_PLAN.storageMb },
      ],
    })
    for (let i = 0; i < 3; i++) await articles.create(me, DATA.articles.input.parse({ title: `a${i}` }) as never)
    const trashed = (await notes.create(me, DATA.notes.input.parse({ title: 'n' }) as never)).id as number
    await notes.update(me, trashed, DATA.notes.update.parse({ archived: true }) as never)
    const map = (await maps.create(me, DATA.maps.input.parse({ title: 'm' }) as never)).id as number
    await articles.create(other, DATA.articles.input.parse({ title: 'theirs' }) as never)
    sqlite.prepare('UPDATE maps SET file_size = ? WHERE id = ?').run(1.5 * 1024 * 1024, map)
    sqlite.prepare("INSERT INTO images (user_id, key, content_type, size, created_at) VALUES (?, ?, 'image/png', ?, 0)").run(me.user!.id, `k-${me.user!.id}`, 1024 * 1024)
    const used = Object.fromEntries((await usageOf(me)).items.map((i) => [i.key, i.used]))
    expect(used).toEqual({ articles: 3, maps: 1, notes: 1, storageMb: 2.5 })
  })
})
