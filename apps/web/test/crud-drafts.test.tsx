import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { CrudForm } from '../src/components/crud'
import { crudClient, useCrudForm } from '../src/lib/crud'
import { clearDraftsOnUserChange, DRAFT_MAX_AGE_MS, fingerprint, readDraft, setDraftUser, writeDraft } from '../src/lib/crud/draft'
import { fakeApi } from './fake-api'
import { renderHookWithProviders, renderWithProviders } from './render'

const schema = z.object({ title: z.string().trim().min(1, 'Enter a title').max(50), body: z.string().max(200).optional() }).strict()
const notes = crudClient<{ id: string; title: string; body?: string }>('notes')
const KEY = 'crud-draft:u1:note-new'

function NewNote({ warn = false, onSaved }: { warn?: boolean; onSaved?: () => void }) {
  const create = notes.useCreate()
  const form = useCrudForm(schema, {
    defaults: { title: '', body: '' },
    draftKey: 'note-new',
    warnOnLeave: warn,
    onSubmit: (v) => create.mutateAsync(v),
    onSuccess: onSaved,
  })
  return <CrudForm form={form} fields={[{ name: 'title', label: 'Title' }, { name: 'body', label: 'Body', type: 'textarea' }]} submitLabel="Create" onCancel={() => {}} />
}

function EditNote({ original }: { original: { title: string; body: string } }) {
  const form = useCrudForm(schema.partial(), { original, draftKey: 'note-edit:1', onSubmit: async () => 'ok' })
  return <CrudForm form={form} fields={[{ name: 'title', label: 'Title' }]} />
}

const stored = () => JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { kept: boolean; values: Record<string, unknown> } | null

beforeEach(() => setDraftUser('u1'))
afterEach(() => {
  sessionStorage.clear()
  setDraftUser(null)
})

describe('draft storage', () => {
  it('reads back only for the same row version, within 24 hours, under 50 KB', () => {
    const fp = fingerprint({ b: 1, a: [1, 2] })
    expect(fingerprint({ a: [1, 2], b: 1 })).toBe(fp) // key order doesn't matter
    expect(writeDraft('u1', 'x', fp, { title: 'T' })).toBe(true)
    expect(readDraft('u1', 'x', fp)).toEqual({ title: 'T' })
    expect(readDraft('u2', 'x', fp)).toBeNull() // another user
    expect(readDraft('u1', 'x', fingerprint({ b: 2 }))).toBeNull() // the row changed: dropped
    expect(sessionStorage.getItem('crud-draft:u1:x')).toBeNull()

    writeDraft('u1', 'old', fp, { title: 'T' })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DRAFT_MAX_AGE_MS + 1)
    expect(readDraft('u1', 'old', fp)).toBeNull()
    vi.restoreAllMocks()

    expect(writeDraft('u1', 'big', fp, { body: 'x'.repeat(60_000) })).toBe(false)
    expect(sessionStorage.getItem('crud-draft:u1:big')).toBeNull()
  })

  it('blocked storage: nothing breaks', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(writeDraft('u1', 'x', '', { a: 1 })).toBe(false)
    expect(readDraft('u1', 'x', '')).toBeNull()
    expect(() => clearDraftsOnUserChange(null)).not.toThrow()
  })

  it('user change: sign-out keeps only "kept" drafts; another user removes the rest', () => {
    writeDraft('u1', 'typing', '', { a: 1 })
    writeDraft('u1', 'refused', '', { a: 2 }, true)
    sessionStorage.setItem('unrelated', 'stays')
    clearDraftsOnUserChange(null)
    expect(sessionStorage.getItem('crud-draft:u1:typing')).toBeNull()
    expect(sessionStorage.getItem('crud-draft:u1:refused')).not.toBeNull()
    clearDraftsOnUserChange('u2')
    expect(sessionStorage.getItem('crud-draft:u1:refused')).toBeNull()
    expect(sessionStorage.getItem('unrelated')).toBe('stays')
  })

  it('a form with a secret-looking field refuses drafts', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const secret = z.object({ name: z.string(), password: z.string() }).strict()
    renderHookWithProviders(() => useCrudForm(secret, { draftKey: 'x', onSubmit: async () => 1 }))
    // the router's error screen catches it (in the app: the generic error page)
    expect(screen.getAllByText(/"password" looks secret/).length).toBeGreaterThan(0)
  })
})

describe('drafts in forms', () => {
  it('typing saves a draft; reopening restores it with a notice; Discard throws it away', async () => {
    fakeApi()
    const first = renderWithProviders(<NewNote />)
    await userEvent.type(screen.getByLabelText('Title *'), 'Half typed')
    await waitFor(() => expect(stored()?.values.title).toBe('Half typed'), { timeout: 2000 })
    first.unmount()

    renderWithProviders(<NewNote />)
    expect(((await screen.findByLabelText('Title *')) as HTMLInputElement).value).toBe('Half typed')
    expect(screen.getByText('Your unsaved changes were restored.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe('')
    expect(stored()).toBeNull()
  })

  it('the last keystrokes are saved even when the page closes within the 500 ms', async () => {
    fakeApi()
    const r = renderWithProviders(<NewNote />)
    await userEvent.type(screen.getByLabelText('Title *'), 'Quick')
    r.unmount()
    expect(stored()?.values.title).toBe('Quick')
  })

  it('a successful save removes the draft', async () => {
    fakeApi()
    renderWithProviders(<NewNote />)
    await userEvent.type(screen.getByLabelText('Title *'), 'Done')
    await waitFor(() => expect(stored()).not.toBeNull(), { timeout: 2000 })
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(stored()).toBeNull())
  })

  it('Cancel removes the draft', async () => {
    fakeApi()
    renderWithProviders(<NewNote />)
    await userEvent.type(screen.getByLabelText('Title *'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(stored()).toBeNull()
  })

  it('session ended (401) while saving: a "kept" draft, sign-in page, values back afterwards', async () => {
    const api = fakeApi()
    api.fail((c) => c.method === 'POST', 401, 'UNAUTHORIZED')
    const r = renderWithProviders(<NewNote warn />, '/notes/new')
    await userEvent.type(screen.getByLabelText('Title *'), 'Important text')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toMatch(/^\/auth\/sign-in\?next=/)) // no "leave?" question
    expect(stored()).toMatchObject({ kept: true, values: { title: 'Important text' } })
    act(() => clearDraftsOnUserChange(null)) // the app sees the user as signed out: the kept draft stays
    r.unmount()

    renderWithProviders(<NewNote />, '/notes/new') // signed in again, back on the form
    expect(((await screen.findByLabelText('Title *')) as HTMLInputElement).value).toBe('Important text')
  })

  it("another user never gets a user's draft", async () => {
    writeDraft('u1', 'note-new', fingerprint(null), { title: 'Private' })
    act(() => setDraftUser('u2'))
    fakeApi()
    renderWithProviders(<NewNote />)
    await new Promise((r) => setTimeout(r, 50))
    expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe('')
  })

  it('edit: restored only if the row is unchanged', async () => {
    const original = { title: 'A', body: '' }
    writeDraft('u1', 'note-edit:1', fingerprint(original), { title: 'A edited' })
    const r = renderWithProviders(<EditNote original={original} />)
    expect(((await screen.findByDisplayValue('A edited')) as HTMLInputElement).value).toBe('A edited')
    r.unmount()
    writeDraft('u1', 'note-edit:1', fingerprint(original), { title: 'A edited' })
    renderWithProviders(<EditNote original={{ title: 'Changed by someone', body: '' }} />)
    await new Promise((r) => setTimeout(r, 50))
    expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe('Changed by someone')
  })
})

describe('leave warning', () => {
  it('asks before leaving with unsaved changes; Stay stays, Leave leaves and drops the draft', async () => {
    fakeApi()
    renderWithProviders(<NewNote warn />, '/notes/new')
    await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }))
    expect(screen.getByTestId('where').textContent).toBe('/elsewhere') // nothing typed: no question
  })

  it('with changes: the question, Stay, then Leave', async () => {
    fakeApi()
    renderWithProviders(<NewNote warn />, '/notes/new')
    await userEvent.type(screen.getByLabelText('Title *'), 'x')
    await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }))
    expect(screen.getByRole('alertdialog').textContent).toMatch(/unsaved changes/)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stay' })))
    await userEvent.click(screen.getByRole('button', { name: 'Stay' }))
    expect(screen.getByTestId('where').textContent).toBe('/notes/new')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }))
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(screen.getByTestId('where').textContent).toBe('/elsewhere')
    expect(stored()).toBeNull()
  })

  it('no question after a successful save that navigates away', async () => {
    fakeApi()
    function Page() {
      const create = notes.useCreate()
      const form = useCrudForm(schema, { defaults: { title: '' }, warnOnLeave: true, onSubmit: (v) => create.mutateAsync(v) })
      return <CrudForm form={form} fields={[{ name: 'title', label: 'Title' }]} submitLabel="Create" />
    }
    renderWithProviders(<Page />, '/notes/new')
    await userEvent.type(screen.getByLabelText('Title *'), 'Saved')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe(''))
    await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }))
    expect(screen.getByTestId('where').textContent).toBe('/elsewhere')
  })

  it('reload / closing the tab: the browser prompt only while there are changes', async () => {
    fakeApi()
    renderWithProviders(<NewNote warn />)
    const ask = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(ask()).toBe(false)
    await userEvent.type(screen.getByLabelText('Title *'), 'x')
    expect(ask()).toBe(true)
  })
})
