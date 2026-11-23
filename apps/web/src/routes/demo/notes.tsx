import { createDemoNoteSchema, updateDemoNoteSchema } from '@backendformat/shared'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiErrorPage } from '../../components/ApiErrorPage'
import { SafeLink } from '../../components/SafeLink'
import { ConfirmDelete, CrudError, CrudForm, CrudList, type FieldSpec } from '../../components/crud'
import { useCrudErrorHandler, useCrudForm } from '../../lib/crud'
import { demoNotes, demoProjects, demoTags, type DemoNote } from '../../lib/resources'

const SORTS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'title', label: 'Title A–Z', unfilteredOnly: true },
  { value: '-title', label: 'Title Z–A', unfilteredOnly: true },
]

/** The note fields of the create and edit forms */
const noteFields: FieldSpec[] = [
  { name: 'title', label: 'Title' },
  { name: 'body', label: 'Details', type: 'textarea' },
  { name: 'url', label: 'Link', placeholder: 'https://…', help: 'A web address starting with https://' },
  { name: 'done', label: 'Done', type: 'checkbox' },
  { name: 'projectId', label: 'Project', type: 'relation', source: demoProjects, labelKey: 'name', query: { sort: 'name' } },
  { name: 'tagIds', label: 'Tags', type: 'relations', source: demoTags, labelKey: 'name' },
]

/** /demo/notes: filters and sort in the address (shareable, Back works), done toggled instantly */
export function NotesPage() {
  const [params, setParams] = useSearchParams()
  const projectId = params.get('project') // '' = no project, null = any
  const done = params.get('done')
  const filtered = projectId !== null || done !== null
  const requested = params.get('sort') ?? '-createdAt'
  const sort = filtered && SORTS.find((s) => s.value === requested)?.unfilteredOnly ? '-createdAt' : requested

  // the API allows ONE filter per list (each list has its own index): choosing one clears the other
  const query =
    projectId !== null ? { projectId: projectId === '' ? null : projectId, sort } : done !== null ? { done: done === 'true', sort } : { sort }
  const list = demoNotes.useList(query, { include: ['project', 'tags'] })
  const projects = demoProjects.useList({ sort: 'name', limit: 100 })
  const handle = useCrudErrorHandler()
  const [error, setError] = useState<unknown>(null)
  const toggle = demoNotes.useUpdate({ optimistic: true, onError: (e) => handle(e) || setError(e) })
  const remove = demoNotes.useRemove()

  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (value === null) next.delete(key)
        else next.set(key, value)
        if (key === 'project' && value !== null) next.delete('done')
        if (key === 'done' && value !== null) next.delete('project')
        return next
      },
      { replace: true },
    )

  return (
    <section>
      <h2>Notes</h2>
      <p>
        <Link to="/demo/notes/new">New note</Link>
      </p>
      <p>
        <label>
          Project{' '}
          <select value={projectId === null ? '' : projectId === '' ? 'none' : projectId} onChange={(e) => setParam('project', e.target.value === '' ? null : e.target.value === 'none' ? '' : e.target.value)}>
            <option value="">Any project</option>
            <option value="none">No project</option>
            {projects.rows.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Status{' '}
          <select value={done ?? ''} onChange={(e) => setParam('done', e.target.value || null)}>
            <option value="">Any</option>
            <option value="false">Open</option>
            <option value="true">Done</option>
          </select>
        </label>{' '}
        <label>
          Sort{' '}
          <select value={sort} onChange={(e) => setParam('sort', e.target.value)}>
            {SORTS.filter((s) => !filtered || !s.unfilteredOnly).map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </p>
      <CrudError error={error} />
      <CrudList
        list={list}
        empty="No notes yet."
        renderItem={(n) => (
          <NoteRow
            note={n}
            onToggle={() => {
              setError(null)
              toggle.mutate({ id: n.id, data: { done: !n.done } })
            }}
            remove={remove}
          />
        )}
      />
    </section>
  )
}

function NoteRow({
  note,
  onToggle,
  remove,
}: {
  note: DemoNote & { project: { name: string } | null; tags: { id: string; name: string }[] }
  onToggle: () => void
  remove: ReturnType<typeof demoNotes.useRemove>
}) {
  const prefetch = () => void demoNotes.prefetch(note.id, { include: ['project', 'tags'] })
  return (
    <>
      <input type="checkbox" checked={note.done} onChange={onToggle} aria-label={`Done: ${note.title}`} />{' '}
      <Link to={`/demo/notes/${note.id}`} onMouseEnter={prefetch} onFocus={prefetch}>
        {note.done ? <s>{note.title}</s> : note.title}
      </Link>
      {note.project && <> · {note.project.name}</>}
      {note.tags.length > 0 && <> · {note.tags.map((t) => t.name).join(', ')}</>}
      {note.url && (
        <>
          {' · '}
          <SafeLink href={note.url}>link</SafeLink>
        </>
      )} · <Link to={`/demo/notes/${note.id}/edit`}>Edit</Link>{' '}
      <ConfirmDelete remove={remove} id={note.id} label={note.title} />
    </>
  )
}

export function NoteNew() {
  const navigate = useNavigate()
  const create = demoNotes.useCreate()
  const form = useCrudForm(createDemoNoteSchema, {
    defaults: { title: '', body: '', url: '', done: false, projectId: null, tagIds: [] },
    draftKey: 'demo-note-new',
    warnOnLeave: true,
    onSubmit: (v) => create.mutateAsync(v),
    onSuccess: (row) => navigate(`/demo/notes/${row.id}`),
  })
  return (
    <section>
      <h2>New note</h2>
      <CrudForm form={form} fields={noteFields} submitLabel="Create note" onCancel={() => navigate('/demo/notes')} />
    </section>
  )
}

export function NoteDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const note = demoNotes.useItem(id, { include: ['project', 'tags'] })
  const remove = demoNotes.useRemove()
  if (note.isPending) return <p aria-busy="true">Loading…</p>
  if (!note.data) return <ApiErrorPage error={note.error} />
  const n = note.data
  return (
    <article>
      <h2>{n.title}</h2>
      <p>{n.done ? 'Done' : 'Open'}</p>
      {n.body && <p style={{ whiteSpace: 'pre-wrap' }}>{n.body}</p>}
      {n.url && (
        <p>
          Link: <SafeLink href={n.url} />
        </p>
      )}
      <p>Project: {n.project ? <Link to={`/demo/projects/${n.project.id}`}>{n.project.name}</Link> : '—'}</p>
      <p>Tags: {n.tags.length ? n.tags.map((t) => t.name).join(', ') : '—'}</p>
      <p>
        <Link to={`/demo/notes/${n.id}/edit`}>Edit</Link> <ConfirmDelete remove={remove} id={n.id} label={n.title} onDone={() => navigate('/demo/notes')} />
      </p>
    </article>
  )
}

export function NoteEdit() {
  const { id } = useParams()
  const note = demoNotes.useItem(id, { include: ['tags'] })
  if (note.isPending) return <p aria-busy="true">Loading…</p>
  if (!note.data) return <ApiErrorPage error={note.error} />
  // key: a different note starts a fresh form
  return <NoteEditForm key={note.data.id} note={note.data} />
}

function NoteEditForm({ note }: { note: DemoNote & { tags: { id: string }[] } }) {
  const navigate = useNavigate()
  const update = demoNotes.useUpdate()
  const form = useCrudForm(updateDemoNoteSchema, {
    original: { title: note.title, body: note.body, url: note.url ?? '', done: note.done, projectId: note.projectId, tagIds: note.tags.map((t) => t.id) },
    draftKey: `demo-note-edit:${note.id}`,
    warnOnLeave: true,
    onSubmit: (data) => update.mutateAsync({ id: note.id, data }),
    onSuccess: () => navigate(`/demo/notes/${note.id}`),
  })
  return (
    <section>
      <h2>Edit note</h2>
      <CrudForm form={form} fields={noteFields} submitLabel="Save changes" onCancel={() => navigate(`/demo/notes/${note.id}`)} />
    </section>
  )
}
