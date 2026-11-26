import { useEffect, useRef, type ReactNode } from 'react'
import type { CrudForm as Form, ListSource, ObjectSchema } from '../../lib/crud'
import type { FileKind } from '@backendformat/shared'
import { FileUpload } from '../FileUpload'
import { MultiRelationSelect } from './MultiRelationSelect'
import { RelationSelect } from './RelationSelect'
import { texts } from '../../lib/texts'

/** What a custom field (`render`) receives */
export type FieldRenderProps = {
  id: string
  value: unknown
  onChange: (value: unknown) => void
  onBlur: () => void
  error?: string
  describedBy?: string
  required: boolean
  max?: number
}

export type FieldSpec = {
  /** The schema field */
  name: string
  label: string
  type?: 'text' | 'textarea' | 'number' | 'checkbox' | 'select' | 'relation' | 'relations' | 'file'
  /** For 'file': what may be uploaded (the value is the file's address, see fileUrlSchema) */
  fileKind?: FileKind | 'any'
  /** For 'select' */
  options?: { value: string; label: string }[]
  /** For 'relation' / 'relations': the other table's crudClient and the field to show */
  source?: ListSource<{ id: string } & Record<string, unknown>>
  labelKey?: string
  /** For 'relation' / 'relations': which of the other table's lists to offer */
  query?: Record<string, unknown>
  help?: string
  placeholder?: string
  /** Anything custom (date pickers, rich text…) */
  render?: (props: FieldRenderProps) => ReactNode
}

type Props<S extends ObjectSchema> = {
  /** From useCrudForm */
  form: Form<S>
  fields: FieldSpec[]
  submitLabel?: string
  onCancel?: () => void
}

/**
 * A form from field specs + useCrudForm. Required and max length come from the shared zod schema.
 * Errors sit under their field (aria-invalid, aria-describedby); the first one gets the focus.
 */
export function CrudForm<S extends ObjectSchema>({ form, fields, submitLabel = texts.common.save, onCancel }: Props<S>) {
  return (
    <form noValidate onSubmit={form.submit} aria-busy={form.busy}>
      <LeaveWarning form={form} />
      {form.restored && (
        <p role="status">
          {texts.forms.restored}{' '}
          <button type="button" onClick={form.discardDraft}>
            {texts.forms.discard}
          </button>
        </p>
      )}
      {fields.map((f) => (
        <Field key={f.name} form={form as unknown as Form<ObjectSchema>} spec={f} />
      ))}
      {form.formError && <p role="alert">{form.formError}</p>}
      {form.info && <p role="status">{form.info}</p>}
      <p>
        <button type="submit" disabled={form.busy} aria-busy={form.busy}>
          {form.busy ? texts.common.saving : submitLabel}
        </button>{' '}
        {onCancel && (
          <button type="button" onClick={() => form.cancel(onCancel)} disabled={form.busy}>
            {texts.common.cancel}
          </button>
        )}
      </p>
    </form>
  )
}

/** "Leave with unsaved changes?" while a link inside the site waits (useCrudForm's warnOnLeave) */
export function LeaveWarning<S extends ObjectSchema>({ form }: { form: Form<S> }) {
  const stayRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (form.leave.asking) stayRef.current?.focus()
  }, [form.leave.asking])
  if (!form.leave.asking) return null
  return (
    <div role="alertdialog" aria-labelledby={form.fieldId('leave-title')}>
      <p id={form.fieldId('leave-title')}>{texts.forms.leaveQuestion}</p>
      <p>
        <button type="button" onClick={form.leave.leave}>
          {texts.forms.leave}
        </button>{' '}
        <button type="button" ref={stayRef} onClick={form.leave.stay}>
          {texts.forms.stay}
        </button>
      </p>
    </div>
  )
}

function Field({ form, spec }: { form: Form<ObjectSchema>; spec: FieldSpec }) {
  const { name, label, type = 'text' } = spec
  const id = form.fieldId(name)
  const { required, max } = form.meta(name)
  const value = (form.values as Record<string, unknown>)[name]
  const error = form.errors[name]
  const describedBy = [error && `${id}-error`, spec.help && `${id}-help`].filter(Boolean).join(' ') || undefined
  const set = (v: unknown) => (form.set as (k: string, v: unknown) => void)(name, v)
  const onBlur = () => form.touch(name)
  const common = { id, name, onBlur, 'aria-invalid': !!error, 'aria-describedby': describedBy, required, disabled: form.busy }

  let control: ReactNode
  if (spec.render) {
    control = spec.render({ id, value, onChange: set, onBlur, error, describedBy, required, max })
  } else if (type === 'textarea') {
    control = <textarea {...common} value={String(value ?? '')} maxLength={max} placeholder={spec.placeholder} onChange={(e) => set(e.target.value)} rows={4} />
  } else if (type === 'number') {
    control = (
      <input
        {...common}
        type="number"
        value={value === undefined || value === null ? '' : String(value)}
        onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value))}
      />
    )
  } else if (type === 'file') {
    control = (
      <FileUpload id={id} value={value as string | null | undefined} onChange={(url) => set(url ?? undefined)} kind={spec.fileKind} describedBy={describedBy} />
    )
  } else if (type === 'checkbox') {
    control = <input {...common} type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} />
  } else if (type === 'select') {
    control = (
      <select {...common} value={String(value ?? '')} onChange={(e) => set(e.target.value)}>
        {!required && <option value="">—</option>}
        {required && !value && <option value="">— Choose —</option>}
        {(spec.options ?? []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  } else if (type === 'relation' && spec.source) {
    control = (
      <RelationSelect
        client={spec.source}
        labelKey={spec.labelKey ?? 'name'}
        query={spec.query}
        value={value as string | null | undefined}
        onChange={set}
        allowNone={!required}
        id={id}
        disabled={form.busy}
        onBlur={onBlur}
        aria-invalid={!!error}
        aria-describedby={describedBy}
      />
    )
  } else if (type === 'relations' && spec.source) {
    control = (
      <MultiRelationSelect
        client={spec.source}
        labelKey={spec.labelKey ?? 'name'}
        query={spec.query}
        value={value as string[] | undefined}
        onChange={set}
        max={max}
        id={id}
        disabled={form.busy}
        onBlur={onBlur}
        aria-describedby={describedBy}
      />
    )
  } else {
    control = <input {...common} type="text" value={String(value ?? '')} maxLength={max} placeholder={spec.placeholder} onChange={(e) => set(e.target.value)} />
  }

  const help = spec.help && <small id={`${id}-help`}>{spec.help}</small>
  const err = error && (
    <span id={`${id}-error`} style={{ display: 'block' }}>
      {error}
    </span>
  )
  const mark = required ? ' *' : ''

  if (type === 'relations') {
    return (
      <fieldset>
        <legend>
          {label}
          {mark}
        </legend>
        {control}
        {help}
        {err}
      </fieldset>
    )
  }
  if (type === 'checkbox') {
    return (
      <p>
        <label>
          {control} {label}
        </label>
        {help}
        {err}
      </p>
    )
  }
  return (
    <p>
      <label htmlFor={id} style={{ display: 'block' }}>
        {label}
        {mark}
      </label>
      {control}
      {help}
      {err}
    </p>
  )
}
