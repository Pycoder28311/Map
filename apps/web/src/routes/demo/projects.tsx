import { createDemoNoteSchema, createDemoProjectSchema, updateDemoProjectSchema } from '@backendformat/shared'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApiErrorPage } from '../../components/ApiErrorPage'
import { ConfirmDelete, CrudForm, CrudList } from '../../components/crud'
import { useCrudForm } from '../../lib/crud'
import { demoNotes, demoProjects, type DemoProject } from '../../lib/resources'

/** /demo/projects: create inline, sort, delete (the notes stay, without a project) */
export function ProjectsPage() {
  const [sort, setSort] = useState('name')
  const list = demoProjects.useList({ sort })
  const create = demoProjects.useCreate()
  const remove = demoProjects.useRemove({ optimistic: true })
  const form = useCrudForm(createDemoProjectSchema, {
    defaults: { name: '' },
    onSubmit: (v) => create.mutateAsync(v),
    successMessage: 'Project created.',
  })
  return (
    <section>
      <h2>Projects</h2>
      <CrudForm form={form} fields={[{ name: 'name', label: 'New project' }]} submitLabel="Add project" />
      <p>
        <label>
          Sort{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Name A–Z</option>
            <option value="-name">Name Z–A</option>
            <option value="-createdAt">Newest first</option>
          </select>
        </label>
      </p>
      <CrudList
        list={list}
        empty="No projects yet."
        renderItem={(p) => (
          <>
            <Link to={`/demo/projects/${p.id}`} onMouseEnter={() => void demoProjects.prefetch(p.id)}>
              {p.name}
            </Link>{' '}
            <ConfirmDelete remove={remove} id={p.id} label={p.name} />
          </>
        )}
      />
    </section>
  )
}

/** /demo/projects/:id: rename, and its notes (the notes list filtered by this project, paginated) */
export function ProjectDetail() {
  const { id } = useParams()
  const project = demoProjects.useItem(id)
  const notes = demoNotes.useList({ projectId: id, sort: '-createdAt' }, { enabled: !!id })
  if (project.isPending) return <p aria-busy="true">Loading…</p>
  if (!project.data) return <ApiErrorPage error={project.error} />
  return (
    <section>
      <h2>{project.data.name}</h2>
      <Rename key={project.data.id} project={project.data} />
      <h3>Notes</h3>
      <p>
        <Link to={`/demo/notes?project=${encodeURIComponent(project.data.id)}`}>Filter the notes list by this project</Link>
      </p>
      <CrudList list={notes} empty="No notes in this project." renderItem={(n) => <Link to={`/demo/notes/${n.id}`}>{n.title}</Link>} />
      <QuickNote projectId={project.data.id} />
    </section>
  )
}

function Rename({ project }: { project: DemoProject }) {
  const update = demoProjects.useUpdate()
  const form = useCrudForm(updateDemoProjectSchema, {
    original: { name: project.name },
    onSubmit: (data) => update.mutateAsync({ id: project.id, data }),
    successMessage: 'Renamed.',
  })
  return <CrudForm form={form} fields={[{ name: 'name', label: 'Name' }]} submitLabel="Rename" />
}

/** The quick-note form only asks for a title (the same rule as the note form) */
const quickNoteSchema = createDemoNoteSchema.pick({ title: true })

/** A note straight into this project: its notes list above refreshes (`invalidates`) */
function QuickNote({ projectId }: { projectId: string }) {
  const create = demoNotes.useCreate()
  const form = useCrudForm(quickNoteSchema, {
    defaults: { title: '' },
    onSubmit: (v) => create.mutateAsync({ ...v, projectId }),
  })
  return <CrudForm form={form} fields={[{ name: 'title', label: 'Quick note in this project' }]} submitLabel="Add note" />
}
