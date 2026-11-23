// /admin/demo-announcements — an admin-only CRUD table (served at /api/admin/demo-announcements:
// active admin with a passkey sign-in, admin rate limit, every change in the audit log).
// Shown behind RequireAdmin; the server checks every request again.
import { createDemoAnnouncementSchema, updateDemoAnnouncementSchema } from '@backendformat/shared'
import { useState } from 'react'
import { Link } from 'react-router'
import { ConfirmDelete, CrudForm, CrudTable, type FieldSpec } from '../../components/crud'
import { useCrudForm } from '../../lib/crud'
import { demoAnnouncements, type DemoAnnouncement } from '../../lib/resources'

const fields: FieldSpec[] = [
  { name: 'title', label: 'Title' },
  { name: 'body', label: 'Text', type: 'textarea' },
]

export default function DemoAnnouncementsPage() {
  const list = demoAnnouncements.useList()
  const remove = demoAnnouncements.useRemove()
  const create = demoAnnouncements.useCreate()
  const [editing, setEditing] = useState<DemoAnnouncement | null>(null)
  const form = useCrudForm(createDemoAnnouncementSchema, {
    defaults: { title: '', body: '' },
    draftKey: 'demo-announcement-new',
    warnOnLeave: true,
    onSubmit: (v) => create.mutateAsync(v),
    successMessage: 'Announcement created.',
  })
  return (
    <main>
      <p>
        <Link to="/">Home</Link> · <Link to="/admin">Admin</Link>
      </p>
      <h1>Announcements (demo)</h1>
      <h2>New announcement</h2>
      <CrudForm form={form} fields={fields} submitLabel="Create" />
      {editing && <Edit key={editing.id} row={editing} onDone={() => setEditing(null)} />}
      <h2>All announcements</h2>
      <CrudTable
        list={list}
        caption="Announcements, newest first"
        columns={[
          { key: 'title', label: 'Title' },
          { key: 'body', label: 'Text' },
          { key: 'createdAt', label: 'Created' },
        ]}
        rowActions={(row) => (
          <>
            <button type="button" onClick={() => setEditing(row)}>
              Edit
            </button>{' '}
            <ConfirmDelete remove={remove} id={row.id} label={row.title} />
          </>
        )}
        empty="No announcements yet."
      />
    </main>
  )
}

function Edit({ row, onDone }: { row: DemoAnnouncement; onDone: () => void }) {
  const update = demoAnnouncements.useUpdate()
  const form = useCrudForm(updateDemoAnnouncementSchema, {
    original: { title: row.title, body: row.body },
    draftKey: `demo-announcement-edit:${row.id}`,
    warnOnLeave: true,
    onSubmit: (data) => update.mutateAsync({ id: row.id, data }),
    onSuccess: onDone,
  })
  return (
    <section>
      <h2>Edit “{row.title}”</h2>
      <CrudForm form={form} fields={fields} submitLabel="Save changes" onCancel={onDone} />
    </section>
  )
}
