// Compile-time only (tsc -p test): the registry's types come from the API and the shared schemas
import { expectTypeOf } from 'vitest'
import type { DemoAnnouncement, DemoNote, DemoProject } from '../src/lib/resources'
import { demoNotes } from '../src/lib/resources'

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
