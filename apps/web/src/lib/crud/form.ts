// useCrudForm(): form state for create and edit, checked with the SAME zod schema the server uses
// (packages/shared). Browser checks are for quick feedback only; the server checks everything again.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { z } from 'zod'
import { fingerprint, readDraft, removeDraft, SECRET_FIELD, useDraftUser, writeDraft } from './draft'
import { crudErrorMessage, fieldErrors, useCrudErrorHandler } from './errors'
import { useLeaveWarning } from './leave'
import { isApiError } from './request'
import { texts } from '../texts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any zod object schema
export type ObjectSchema = z.ZodObject<any>
type Values<S extends ObjectSchema> = Partial<z.input<S>>
/** What onSubmit receives: the schema's output. Edit forms use the update schema (all optional), so
 * sending only the changed fields matches its type */
type Output<S extends ObjectSchema> = z.output<S>

type FieldSchema = z.ZodType
/** The parts of zod's internal definition read here (zod 4) */
type Def = { type?: string; innerType?: FieldSchema; checks?: { _zod: { def: { check: string; maximum?: number } } }[] }
const defOf = (f: FieldSchema) => (f as unknown as { _zod: { def: Def } })._zod.def

/** The schema of one field without optional / nullable / default wrappers */
function inner(field: FieldSchema): FieldSchema {
  let f = field
  for (let i = 0; i < 10 && defOf(f).innerType; i++) f = defOf(f).innerType!
  return f
}

/**
 * What a form field needs to know from the schema: required?, max length / max items.
 * `editing`: update schemas make every field optional (only changes are sent), but a text that
 * can't be empty (e.g. a title) is still required for the user.
 */
export function fieldMeta(schema: ObjectSchema, name: string, editing = false): { required: boolean; max?: number } {
  const field = schema.shape[name] as FieldSchema | undefined
  if (!field) return { required: false }
  const base = inner(field)
  const max = defOf(base).checks?.find((c) => c._zod.def.check === 'max_length')?._zod.def.maximum
  const cannotBeEmpty = defOf(base).type === 'string' && !field.safeParse('').success && !field.safeParse(null).success
  return { required: !field.safeParse(undefined).success || (editing && cannotBeEmpty), max }
}

/**
 * Prepares values for the schema: drops fields the schema doesn't have (it is .strict(), the API
 * would refuse them), removes duplicates from lists, and turns an empty text the field doesn't
 * accept into null (if allowed) or "left out" (if optional).
 */
export function cleanValues(
  schema: ObjectSchema,
  values: Record<string, unknown>,
  /** Keep an empty text as '' for these fields (edit: a filled-in field the user emptied must be checked, not skipped) */
  keepEmpty: (key: string) => boolean = () => false,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, raw] of Object.entries(values)) {
    const field = schema.shape[key] as FieldSchema | undefined
    if (!field) continue
    let v = Array.isArray(raw) ? [...new Set(raw)] : raw
    if (v === '' && !keepEmpty(key) && !field.safeParse('').success) {
      if (field.safeParse(null).success) v = null
      else if (field.safeParse(undefined).success) continue
    }
    if (v === undefined) continue
    out[key] = v
  }
  return out
}

const same = (a: unknown, b: unknown) => {
  if (Array.isArray(a) && Array.isArray(b)) {
    const set = new Set(a)
    return a.length === b.length && b.every((x) => set.has(x)) && set.size === new Set(b).size
  }
  return (a ?? null) === (b ?? null)
}

/** Only the fields whose value differs from `original` (lists compared as sets: order doesn't matter) */
export function changedFields<T extends Record<string, unknown>>(original: Record<string, unknown>, values: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(values) as (keyof T & string)[]) if (!same(original[key], values[key])) out[key] = values[key]
  return out
}

/** Runs the schema; errors per field (the first message of each) */
function validate<S extends ObjectSchema>(schema: S, values: Record<string, unknown>, keepEmpty?: (key: string) => boolean) {
  const result = schema.safeParse(cleanValues(schema, values, keepEmpty))
  if (result.success) return { ok: true as const, data: result.data as Output<S>, errors: {} as Record<string, string> }
  const errors: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? '')
    if (key && !errors[key]) errors[key] = issue.message
  }
  return { ok: false as const, data: null, errors }
}

export type CrudFormOptions<S extends ObjectSchema, R> = {
  /** Start values of a new (create) form */
  defaults?: Values<S>
  /** Edit (use the UPDATE schema): the loaded row as form values. Only changed fields are sent; no change → no request */
  original?: Values<S>
  /** Sends the checked values, usually create.mutateAsync or (v) => update.mutateAsync({ id, data: v }) */
  onSubmit: (values: Output<S>) => Promise<R>
  onSuccess?: (result: R) => void
  onError?: (err: unknown) => void
  /** Shown after a successful save */
  successMessage?: string
  /**
   * Keep unsent values in this tab (lib/crud/draft.ts) under this name, e.g. 'note-new' or
   * `note-edit:${id}`: they come back after signing in again. Not for forms with secrets
   * (refused at startup for password / secret / token / key fields)
   */
  draftKey?: string
  /** Ask before leaving with unsaved changes (links in the site, reload, closing the tab) */
  warnOnLeave?: boolean
}

export function useCrudForm<S extends ObjectSchema, R = unknown>(schema: S, opts: CrudFormOptions<S, R>) {
  const formId = useId()
  const handle = useCrudErrorHandler()
  const start = (opts.original ?? opts.defaults ?? {}) as Values<S>
  const [values, setValues] = useState<Values<S>>(start)
  const [baseline, setBaseline] = useState<Values<S>>(start)
  const [touched, setTouched] = useState<Set<string>>(() => new Set())
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false) // blocks a second submit before React re-renders (double click)
  const editing = opts.original !== undefined
  const { draftKey } = opts
  if (draftKey) {
    const secret = Object.keys(schema.shape).find((k) => SECRET_FIELD.test(k))
    if (secret) throw new Error(`useCrudForm: "${secret}" looks secret, so this form can't use draftKey`)
  }
  const userId = useDraftUser()
  const [draftFingerprint] = useState(() => fingerprint(opts.original ?? null))
  const [restored, setRestored] = useState(false)
  const [restoreChecked, setRestoreChecked] = useState(false)
  /** The form is finished (saved / discarded / left on purpose): no more draft writes */
  const doneRef = useRef(false)

  const check = useMemo(() => {
    const before = baseline as Record<string, unknown>
    const keepEmpty = editing ? (k: string) => typeof before[k] === 'string' && before[k] !== '' : undefined
    return validate(schema, values as Record<string, unknown>, keepEmpty)
  }, [schema, values, baseline, editing])
  const changes = useMemo(
    () => (check.ok ? changedFields(cleanValues(schema, baseline as Record<string, unknown>), check.data as Record<string, unknown>) : null),
    [check, schema, baseline],
  )
  const dirty = Object.keys(values).some((k) => !same((values as Record<string, unknown>)[k], (baseline as Record<string, unknown>)[k]))
  const { blocker, allowNextLeave } = useLeaveWarning(!!opts.warnOnLeave && dirty && !busy)

  // ── drafts ──
  // 1. once the user is known: bring back this form's draft (only fields the schema has)
  useEffect(() => {
    if (!draftKey || !userId || restoreChecked) return
    // reading storage (outside React) once the user is known, which can be after the first render
    // oxlint-disable-next-line react/set-state-in-effect
    setRestoreChecked(true)
    const d = readDraft(userId, draftKey, draftFingerprint)
    if (!d) return
    const known = Object.fromEntries(Object.entries(d).filter(([k]) => k in schema.shape))
    if (Object.keys(known).length === 0) return
    setValues((v) => ({ ...v, ...known }))
    setRestored(true)
  }, [draftKey, userId, restoreChecked, draftFingerprint, schema])

  // 2. while typing: save at most every 500 ms; nothing unsaved → no draft
  const latest = useRef({ values, dirty, userId })
  useLayoutEffect(() => {
    latest.current = { values, dirty, userId }
  })
  useEffect(() => {
    if (!draftKey || !userId || !restoreChecked || doneRef.current) return
    if (!dirty) {
      removeDraft(userId, draftKey)
      return
    }
    const t = setTimeout(() => writeDraft(userId, draftKey, draftFingerprint, values as Record<string, unknown>), 500)
    return () => clearTimeout(t)
  }, [draftKey, userId, restoreChecked, dirty, values, draftFingerprint])

  // 3. leaving the page (unmount) inside those 500 ms: save the last keystrokes too
  useEffect(
    () => () => {
      const { values: v, dirty: d, userId: u } = latest.current
      if (draftKey && u && d && !doneRef.current) writeDraft(u, draftKey, draftFingerprint, v as Record<string, unknown>)
    },
    [draftKey, draftFingerprint],
  )

  /** The form is done on purpose: no draft, no "leave?" question */
  const finish = useCallback(() => {
    doneRef.current = true
    allowNextLeave()
    if (draftKey && userId) removeDraft(userId, draftKey)
    setRestored(false)
  }, [allowNextLeave, draftKey, userId])

  /** Errors to show: the browser's after a field was touched (all after a submit), plus the server's */
  const errors: Record<string, string> = { ...serverErrors }
  for (const [k, msg] of Object.entries(check.errors)) if (submitted || touched.has(k)) errors[k] = msg

  const fieldId = useCallback((name: string) => `${formId}-${name}`, [formId])

  const set = useCallback(<K extends keyof Values<S> & string>(name: K, value: Values<S>[K]) => {
    doneRef.current = false
    setValues((v) => ({ ...v, [name]: value }))
    setServerErrors((e) => (e[name] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== name)) : e))
    setInfo(null)
  }, [])
  const touch = useCallback((name: string) => setTouched((t) => (t.has(name) ? t : new Set(t).add(name))), [])

  const focusFirst = (errs: Record<string, string>) => {
    const first = Object.keys(schema.shape).find((k) => errs[k])
    if (first) setTimeout(() => document.getElementById(fieldId(first))?.focus(), 0)
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    if (busyRef.current) return
    setSubmitted(true)
    setFormError(null)
    setInfo(null)
    if (!check.ok) {
      focusFirst(check.errors)
      return
    }
    const payload = (editing ? changes : check.data) as Output<S>
    if (editing && Object.keys(payload).length === 0) {
      setInfo(texts.forms.noChanges)
      return
    }
    busyRef.current = true
    setBusy(true)
    try {
      const result = await opts.onSubmit(payload)
      finish()
      setServerErrors({})
      setSubmitted(false)
      setTouched(new Set())
      if (editing) setBaseline(values)
      else {
        setValues((opts.defaults ?? {}) as Values<S>)
        setBaseline((opts.defaults ?? {}) as Values<S>)
      }
      if (opts.successMessage) setInfo(opts.successMessage)
      opts.onSuccess?.(result)
    } catch (err) {
      const byField = fieldErrors(err)
      const known = Object.fromEntries(Object.entries(byField).filter(([k]) => k in schema.shape))
      setServerErrors(known)
      if (Object.keys(known).length) focusFirst(known)
      else {
        // the session ended (401) or admin power needs a passkey again: the page goes away, so keep
        // the values ("kept" survives the sign-out) and leave without asking
        if (isApiError(err) && (err.status === 401 || err.code === 'ADMIN_REAUTH_REQUIRED')) {
          if (draftKey && userId) writeDraft(userId, draftKey, draftFingerprint, values as Record<string, unknown>, true)
          doneRef.current = true
          allowNextLeave()
        }
        if (!handle(err)) setFormError(crudErrorMessage(err))
      }
      opts.onError?.(err)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function reset(next?: Values<S>) {
    if (draftKey && userId) removeDraft(userId, draftKey)
    setRestored(false)
    const v = (next ?? (editing ? baseline : (opts.defaults ?? {}))) as Values<S>
    setValues(v)
    if (next) setBaseline(next)
    setTouched(new Set())
    setSubmitted(false)
    setServerErrors({})
    setFormError(null)
    setInfo(null)
  }

  const meta = useCallback((name: string) => fieldMeta(schema, name, editing), [schema, editing])

  /** Throws the restored draft away: back to the start values */
  const discardDraft = () => reset()

  /** Cancel on purpose (e.g. a Cancel button): no draft, no "leave?" question, then `then()` */
  const cancel = (then?: () => void) => {
    finish()
    then?.()
  }

  /** The "leave with unsaved changes?" question: `asking`, then leave() or stay() */
  const leave = {
    asking: blocker.state === 'blocked',
    leave: () => {
      finish()
      if (blocker.state === 'blocked') blocker.proceed()
    },
    stay: () => {
      if (blocker.state === 'blocked') blocker.reset()
    },
  }

  return { schema, values, set, touch, errors, formError, info, busy, dirty, submit, reset, fieldId, meta, restored, discardDraft, cancel, leave }
}

export type CrudForm<S extends ObjectSchema = ObjectSchema> = ReturnType<typeof useCrudForm<S>>
