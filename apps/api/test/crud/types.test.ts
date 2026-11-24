import { hc } from 'hono/client'
import { describe, expectTypeOf, it } from 'vitest'
import type { AppType, CrudOperations } from '../../src/index'
import type { TestAppType } from '../fixtures/app'

// Compile-time checks: the typed client (what apps/web uses) knows the CRUD routes, inputs and outputs.
describe('typed client', () => {
  it('infers routes, bodies and responses', () => {
    const api = hc<TestAppType>('http://localhost')
    type CreateBody = Parameters<typeof api.api.notes.$post>[0]['json']
    expectTypeOf<CreateBody>().toEqualTypeOf<{ title: string; body?: string; pinned?: boolean; projectId?: string | null; tagIds?: string[] }>()

    type GetOut = Awaited<ReturnType<Awaited<ReturnType<(typeof api.api.notes)[':id']['$get']>>['json']>>
    expectTypeOf<GetOut>().toMatchTypeOf<{ id: string; title: string; pinned: boolean; projectId: string | null; createdAt: string }>()

    type ListOut = Awaited<ReturnType<Awaited<ReturnType<typeof api.api.notes.$get>>['json']>>
    expectTypeOf<ListOut['nextCursor']>().toEqualTypeOf<string | null>()
    expectTypeOf<ListOut['items'][number]['title']>().toEqualTypeOf<string>()

    // only type-checked, never called (calling it would send a real request)
    // @ts-expect-error — not a field of the create body
    const refused = () => api.api.notes.$post({ json: { title: 'x', userId: 'someone' } })
    void refused
  })

  it("keeps ONLY the resource's operations in the route types", () => {
    const api = hc<AppType>('http://localhost')
    expectTypeOf<CrudOperations['demo-tags']>().toEqualTypeOf<'list' | 'create' | 'update' | 'remove'>()
    expectTypeOf(api.api['demo-tags'].$get).toBeFunction()
    expectTypeOf(api.api['demo-tags'][':id'].$patch).toBeFunction()
    // @ts-expect-error — demo-tags has no "get" operation, so GET /:id isn't in the types
    const noGet = () => api.api['demo-tags'][':id'].$get({ param: { id: 'x' } })
    void noGet
  })
})
