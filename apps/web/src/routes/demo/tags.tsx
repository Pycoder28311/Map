import { createDemoTagSchema, updateDemoTagSchema } from '@backendformat/shared'
import { useState } from 'react'
import { ConfirmDelete, CrudForm, CrudList } from '../../components/crud'
import { useCrudForm } from '../../lib/crud'
import { demoTags, type DemoTag } from '../../lib/resources'

/** /demo/tags: add (a duplicate name → "This already exists."), rename inline, delete */
export function TagsPage() {
  const list = demoTags.useList({ sort: 'name' })
  const create = demoTags.useCreate()
  const remove = demoTags.useRemove({ optimistic: true })
  const [editing, setEditing] = useState<string | null>(null)
  const form = useCrudForm(createDemoTagSchema, { defaults: { name: '' }, onSubmit: (v) => create.mutateAsync(v) })
  return (
    <section>
      <h2>Tags</h2>
      <CrudForm form={form} fields={[{ name: 'name', label: 'New tag' }]} submitLabel="Add tag" />
      <CrudList
        list={list}
        empty="No tags yet."
        renderItem={(t) =>
          editing === t.id ? (
            <RenameTag tag={t} onDone={() => setEditing(null)} />
          ) : (
            <>
              {t.name}{' '}
              <button type="button" onClick={() => setEditing(t.id)}>
                Rename
              </button>{' '}
              <ConfirmDelete remove={remove} id={t.id} label={t.name} />
            </>
          )
        }
      />
    </section>
  )
}

function RenameTag({ tag, onDone }: { tag: DemoTag; onDone: () => void }) {
  const update = demoTags.useUpdate()
  const form = useCrudForm(updateDemoTagSchema, {
    original: { name: tag.name },
    onSubmit: (data) => update.mutateAsync({ id: tag.id, data }),
    onSuccess: onDone,
  })
  return <CrudForm form={form} fields={[{ name: 'name', label: `Rename “${tag.name}”` }]} submitLabel="Save" onCancel={onDone} />
}
