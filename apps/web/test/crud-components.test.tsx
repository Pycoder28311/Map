import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ConfirmDelete, CrudForm, CrudList, CrudTable, MultiRelationSelect, RelationSelect } from '../src/components/crud'
import { crudClient, formatCell, usePagedSource, useCrudForm } from '../src/lib/crud'
import { fakeApi } from './fake-api'
import { renderWithProviders } from './render'

type Note = { id: string; title: string; done?: boolean; projectId?: string | null; tagIds?: string[] }
const notes = crudClient<Note, Partial<Note>>('notes')
const projects = crudClient<{ id: string; name: string }>('projects')
const tags = crudClient<{ id: string; name: string }>('tags')

function NotesList() {
  const list = notes.useList()
  return <CrudList list={list} renderItem={(n) => n.title} empty="No notes" />
}

describe('<CrudList> / <LoadMore>', () => {
  it('rows are text (never HTML), Load more fetches the next page', async () => {
    const api = fakeApi()
    api.seed('notes', [
      { id: 'a', title: '<img src=x onerror="alert(1)">' },
      { id: 'b', title: 'B' },
      { id: 'c', title: 'C' },
    ])
    const { container } = renderWithProviders(<NotesList />)
    expect(await screen.findByText('<img src=x onerror="alert(1)">')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('C')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })
  it('empty and error states', async () => {
    const api = fakeApi()
    renderWithProviders(<NotesList />)
    expect(await screen.findByText('No notes')).toBeTruthy()
    api.fail(() => true, 500, 'INTERNAL_ERROR', 'SQL details')
    await notes.invalidate()
    expect((await screen.findByRole('alert')).textContent).toBe('Something went wrong. Please try again.')
  })
})

describe('<CrudTable>', () => {
  it('columns, default text cells, row actions, Enter opens a row', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A', done: true, projectId: null }])
    const open = vi.fn()
    function Table() {
      const list = notes.useList()
      return (
        <CrudTable
          list={list}
          columns={[{ key: 'title', label: 'Title' }, { key: 'done', label: 'Done' }, { key: 'projectId', label: 'Project' }]}
          rowActions={(r) => <button type="button">Edit {r.title}</button>}
          onRowClick={open}
        />
      )
    }
    renderWithProviders(<Table />)
    const row = (await screen.findByText('A')).closest('tr')!
    expect(within(row).getByText('Yes')).toBeTruthy()
    expect(within(row).getByText('—')).toBeTruthy()
    await userEvent.click(within(row).getByRole('button', { name: 'Edit A' }))
    expect(open).not.toHaveBeenCalled() // a click on an action doesn't open the row
    row.focus()
    await userEvent.keyboard('{Enter}')
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
  })
  it('formatCell', () => {
    expect(formatCell([{ name: 'x' }, { name: 'y' }])).toBe('x, y')
    expect(formatCell({ title: 'T' })).toBe('T')
    expect(formatCell(false)).toBe('No')
    expect(formatCell(3)).toBe('3')
  })
  it('works with usePagedSource (endpoints outside the CRUD system)', async () => {
    const pages: Record<string, { items: { id: string; action: string }[]; nextCursor: string | null }> = {
      first: { items: [{ id: '1', action: 'ban-user' }], nextCursor: 'p2' },
      p2: { items: [{ id: '2', action: 'set-role' }], nextCursor: null },
    }
    function Log() {
      const list = usePagedSource(['log'], async (cursor) => pages[cursor ?? 'first']!)
      return <CrudTable list={list} columns={[{ key: 'action', label: 'Action' }]} />
    }
    renderWithProviders(<Log />)
    expect(await screen.findByText('ban-user')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('set-role')).toBeTruthy()
  })
})

describe('<ConfirmDelete>', () => {
  function Row({ onDone }: { onDone: () => void }) {
    const remove = notes.useRemove()
    return <ConfirmDelete remove={remove} id="a" label="Milk" onDone={onDone} />
  }
  it('asks first; explains HAS_RELATED_ITEMS; deletes on yes', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'Milk' }])
    const onDone = vi.fn()
    renderWithProviders(<Row onDone={onDone} />)
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(api.calls).toHaveLength(0) // nothing sent before confirming
    api.fail((c) => c.method === 'DELETE', 409, 'HAS_RELATED_ITEMS')
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/related items/)
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(api.rows('notes')).toHaveLength(0)
  })
})

describe('relation pickers', () => {
  it('<RelationSelect> offers the rows and "none"', async () => {
    const api = fakeApi()
    api.seed('projects', [{ id: 'p1', name: 'Home' }])
    const onChange = vi.fn()
    renderWithProviders(<RelationSelect client={projects} labelKey="name" value="p1" onChange={onChange} id="proj" />)
    const select = await screen.findByRole('combobox')
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false))
    expect(screen.getByRole('option', { name: 'Home' })).toBeTruthy()
    await userEvent.selectOptions(select, '')
    expect(onChange).toHaveBeenCalledWith(null)
    expect(api.calls[0]!.query.limit).toBe('100')
  })
  it('<MultiRelationSelect> no more than max', async () => {
    const api = fakeApi()
    api.seed('tags', [
      { id: 't1', name: 'red' },
      { id: 't2', name: 'blue' },
    ])
    const onChange = vi.fn()
    renderWithProviders(<MultiRelationSelect client={tags} labelKey="name" value={['t1']} onChange={onChange} max={1} />)
    const blue = await screen.findByRole('checkbox', { name: 'blue' })
    expect((blue as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('1 of 1 selected')).toBeTruthy()
    await userEvent.click(screen.getByRole('checkbox', { name: 'red' }))
    expect(onChange).toHaveBeenCalledWith([])
  })
})

describe('<CrudForm>', () => {
  const schema = z
    .object({
      title: z.string().trim().min(1, 'Enter a title').max(20),
      body: z.string().max(100).optional(),
      done: z.boolean().optional(),
      projectId: z.string().min(1).nullable().optional(),
      tagIds: z.array(z.string()).max(2).optional(),
    })
    .strict()

  function NewNote() {
    const create = notes.useCreate()
    const form = useCrudForm(schema, { defaults: { title: '', body: '' }, onSubmit: (v) => create.mutateAsync(v), successMessage: 'Saved.' })
    return (
      <CrudForm
        form={form}
        fields={[
          { name: 'title', label: 'Title' },
          { name: 'body', label: 'Body', type: 'textarea', help: 'Optional' },
          { name: 'done', label: 'Done', type: 'checkbox' },
          { name: 'projectId', label: 'Project', type: 'relation', source: projects, labelKey: 'name' },
          { name: 'tagIds', label: 'Tags', type: 'relations', source: tags, labelKey: 'name' },
        ]}
        submitLabel="Create"
      />
    )
  }

  it('labels, required mark and max length from the schema; error under the field, focus on it', async () => {
    fakeApi()
    renderWithProviders(<NewNote />)
    const title = screen.getByLabelText('Title *') as HTMLInputElement
    expect(title.maxLength).toBe(20)
    expect((screen.getByLabelText('Body') as HTMLTextAreaElement).getAttribute('aria-describedby')).toMatch(/-help$/)
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(screen.getByText('Enter a title')).toBeTruthy()
    expect(title.getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(title))
  })

  it('creates with the picked relations and resets', async () => {
    const api = fakeApi()
    api.seed('projects', [{ id: 'p1', name: 'Home' }])
    api.seed('tags', [{ id: 't1', name: 'red' }])
    renderWithProviders(<NewNote />)
    await userEvent.type(screen.getByLabelText('Title *'), '  Milk ')
    await userEvent.click(screen.getByLabelText('Done'))
    const project = screen.getByLabelText('Project')
    await waitFor(() => expect(screen.getByRole('option', { name: 'Home' })).toBeTruthy())
    await userEvent.selectOptions(project, 'p1')
    await userEvent.click(await screen.findByRole('checkbox', { name: 'red' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('Saved.')).toBeTruthy()
    const post = api.calls.find((c) => c.method === 'POST')!
    expect(post.body).toEqual({ title: 'Milk', body: '', done: true, projectId: 'p1', tagIds: ['t1'] })
    expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe('')
  })

  it('a server VALIDATION_ERROR lands on its field', async () => {
    const api = fakeApi()
    api.fail((c) => c.method === 'POST', 400, 'VALIDATION_ERROR', 'title: Already used')
    renderWithProviders(<NewNote />)
    await userEvent.type(screen.getByLabelText('Title *'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('Already used')).toBeTruthy()
  })

  it('401 while saving → sign-in page, coming back here', async () => {
    const api = fakeApi()
    api.fail((c) => c.method === 'POST', 401, 'UNAUTHORIZED')
    renderWithProviders(<NewNote />, '/demo/notes/new')
    await userEvent.type(screen.getByLabelText('Title *'), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/auth/sign-in?next=%2Fdemo%2Fnotes%2Fnew'))
  })
})
