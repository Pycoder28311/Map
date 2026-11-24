// Compile-time only (tsc -p test): the registry's types come from the API and the shared schemas
import { expectTypeOf } from 'vitest'
import type { DemoAnnouncement, DemoNote, DemoProject } from '../src/lib/resources'
import { demoAnnouncements, demoNotes, demoTags } from '../src/lib/resources'

expectTypeOf<DemoNote>().not.toBeAny()
expectTypeOf<DemoAnnouncement>().not.toBeAny()
expectTypeOf<DemoNote>().toMatchTypeOf<{ id: string; title: string; body: string; done: boolean; projectId: string | null; createdAt: string }>()
expectTypeOf<DemoProject>().toMatchTypeOf<{ id: string; name: string }>()
expectTypeOf<DemoAnnouncement>().toMatchTypeOf<{ id: string; title: string; body: string; createdAt: string }>()
type CreateArg = Parameters<ReturnType<typeof demoNotes.useCreate>['mutate']>[0]
expectTypeOf<CreateArg>().toMatchTypeOf<{ title: string; tagIds?: string[] }>()
// @ts-expect-error — not a filter of demo-notes
export const badFilter = () => demoNotes.useList({ title: 'x' })
// @ts-expect-error — not an includable relation
export const badInclude = () => demoNotes.useList({}, { include: ['owner'] })
// Only the hooks of the table's operations (the API's `operations`) exist
expectTypeOf(demoTags.useList).toBeFunction()
expectTypeOf(demoTags.useRemove).toBeFunction()
// @ts-expect-error — demo-tags has no "get" operation: no useItem
export const noItem = () => demoTags.useItem('x')
// @ts-expect-error — nor prefetch (it loads one row)
export const noPrefetch = () => demoAnnouncements.prefetch('x')
