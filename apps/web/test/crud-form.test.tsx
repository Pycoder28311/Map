import { act, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { changedFields, cleanValues, fieldMeta, useCrudForm } from '../src/lib/crud'
import { ApiError } from '../src/lib/crud/request'
import { renderHookWithProviders } from './render'

const schema = z
  .object({
    title: z.string().trim().min(1, 'Enter a title').max(10, 'Too long'),
    body: z.string().trim().max(50).optional(),
    projectId: z.string().min(1).nullable().optional(),
    tagIds: z.array(z.string()).max(3, 'At most 3').optional(),
    count: z.number().int().optional(),
  })
  .strict()

describe('helpers', () => {
  it('fieldMeta reads required and max from the schema', () => {
    expect(fieldMeta(schema, 'title')).toEqual({ required: true, max: 10 })
    expect(fieldMeta(schema, 'body')).toEqual({ required: false, max: 50 })
    expect(fieldMeta(schema, 'tagIds')).toEqual({ required: false, max: 3 })
    expect(fieldMeta(schema, 'nope')).toEqual({ required: false })
    // edit (update schema: all optional): a text that can't be empty is still required
    expect(fieldMeta(schema.partial(), 'title', true).required).toBe(true)
    expect(fieldMeta(schema.partial(), 'body', true).required).toBe(false)
    expect(fieldMeta(schema.partial(), 'projectId', true).required).toBe(false)
  })
  it('cleanValues drops unknown fields, de-duplicates lists, empty → null or left out', () => {
    expect(cleanValues(schema, { title: 'x', userId: 'evil', id: '1', tagIds: ['a', 'a', 'b'], projectId: '', count: undefined })).toEqual({
      title: 'x',
      tagIds: ['a', 'b'],
      projectId: null,
    })
    expect(cleanValues(schema, { body: '' })).toEqual({ body: '' }) // '' is a valid body: kept (clears it)
  })
  it('changedFields: only differences; lists as sets; null and missing are the same', () => {
    expect(changedFields({ title: 'a', tagIds: ['x', 'y'], projectId: null }, { title: 'a', tagIds: ['y', 'x'], projectId: undefined })).toEqual({})
    expect(changedFields({ title: 'a', tagIds: ['x'] }, { title: 'b', tagIds: ['x', 'z'] })).toEqual({ title: 'b', tagIds: ['x', 'z'] })
  })
})

describe('useCrudForm', () => {
  it('shows schema errors after touch / submit and sends nothing while invalid', async () => {
    const onSubmit = vi.fn(async () => 'ok')
    const h = renderHookWithProviders(() => useCrudForm(schema, { defaults: { title: '' }, onSubmit }))
    expect(h.result.current.errors).toEqual({}) // nothing shown before touching
    act(() => h.result.current.touch('title'))
    expect(h.result.current.errors.title).toBe('Enter a title')
    act(() => h.result.current.set('tagIds', ['a', 'b', 'c', 'd']))
    await act(() => h.result.current.submit())
    expect(h.result.current.errors.tagIds).toBe('At most 3')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('create: sends cleaned values (trimmed, no extra keys), then resets', async () => {
    const onSubmit = vi.fn(async (_v: unknown) => 'ok')
    const onSuccess = vi.fn()
    const h = renderHookWithProviders(() => useCrudForm(schema, { defaults: { title: '' }, onSubmit, onSuccess, successMessage: 'Saved.' }))
    act(() => {
      h.result.current.set('title', '  Hi  ')
      h.result.current.set('projectId', '')
      ;(h.result.current.set as (k: string, v: unknown) => void)('userId', 'evil')
    })
    await act(() => h.result.current.submit())
    expect(onSubmit).toHaveBeenCalledWith({ title: 'Hi', projectId: null })
    expect(onSuccess).toHaveBeenCalledWith('ok')
    expect(h.result.current.values).toEqual({ title: '' })
    expect(h.result.current.info).toBe('Saved.')
  })

  it('edit: sends only changed fields; nothing changed → no request', async () => {
    const onSubmit = vi.fn(async (_v: unknown) => 'ok')
    const original = { title: 'A', body: 'b', tagIds: ['x', 'y'] }
    const h = renderHookWithProviders(() => useCrudForm(schema, { original, onSubmit }))
    act(() => h.result.current.set('tagIds', ['y', 'x']))
    await act(() => h.result.current.submit())
    expect(onSubmit).not.toHaveBeenCalled()
    expect(h.result.current.info).toBe('No changes.')
    act(() => h.result.current.set('body', 'new'))
    await act(() => h.result.current.submit())
    expect(onSubmit).toHaveBeenCalledWith({ body: 'new' })
    // after saving, the saved values are the new starting point
    await act(() => h.result.current.submit())
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('edit: emptying a required field is an error, not "no changes"', async () => {
    const onSubmit = vi.fn(async (_v: unknown) => 'ok')
    const h = renderHookWithProviders(() => useCrudForm(schema.partial(), { original: { title: 'A', body: 'b' }, onSubmit }))
    act(() => h.result.current.set('title', ''))
    await act(() => h.result.current.submit())
    expect(h.result.current.errors.title).toBe('Enter a title')
    expect(onSubmit).not.toHaveBeenCalled()
    act(() => h.result.current.set('body', ''))
    act(() => h.result.current.set('title', 'A'))
    await act(() => h.result.current.submit())
    expect(onSubmit).toHaveBeenCalledWith({ body: '' }) // an optional text can be cleared
  })

  it('one request per double click', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(() => new Promise<void>((r) => (finish = r)))
    const h = renderHookWithProviders(() => useCrudForm(schema, { defaults: { title: 'x' }, onSubmit }))
    let a!: Promise<void>, b!: Promise<void>
    act(() => {
      a = h.result.current.submit()
      b = h.result.current.submit()
    })
    await waitFor(() => expect(h.result.current.busy).toBe(true))
    finish()
    await act(async () => {
      await a
      await b
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('server errors: VALIDATION_ERROR on the field, others as the form error', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'VALIDATION_ERROR', 'title: Taken'))
      .mockRejectedValueOnce(new ApiError(409, 'ALREADY_EXISTS', 'x'))
    const h = renderHookWithProviders(() => useCrudForm(schema, { defaults: { title: 'x' }, onSubmit }))
    await act(() => h.result.current.submit())
    expect(h.result.current.errors.title).toBe('Taken')
    expect(h.result.current.formError).toBeNull()
    act(() => h.result.current.set('title', 'y')) // editing the field clears its server error
    expect(h.result.current.errors.title).toBeUndefined()
    await act(() => h.result.current.submit())
    expect(h.result.current.formError).toBe('This already exists.')
  })
})
