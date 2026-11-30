import { site } from '@backendformat/shared'
import { describe, expect, it, vi } from 'vitest'
import { uploadFile } from '../src/lib/files'
import { texts } from '../src/lib/texts'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const PDF = new TextEncoder().encode('%PDF-1.7\n')
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')

describe('uploadFile (lib/files.ts)', () => {
  it('checks the type and size before sending anything', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await uploadFile(new File([SVG], 'x.svg'))).error?.code).toBe('UNSUPPORTED_FILE_TYPE')
    expect((await uploadFile(new File([PDF], 'x.pdf'), 'image')).error?.code).toBe('UNSUPPORTED_FILE_TYPE')
    const big = new Uint8Array(site.uploads.imageMaxBytes + 1)
    big.set(PNG)
    expect((await uploadFile(new File([big], 'big.png'))).error?.code).toBe('FILE_TOO_LARGE')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends the file as a form and returns the stored file, or the API error', async () => {
    const stored = { id: 'f1', url: '/api/files/f1', kind: 'image', contentType: 'image/png', size: PNG.length, name: 'x.png', createdAt: '' }
    const fetch = vi.fn(async () => Response.json(stored, { status: 201 }))
    vi.stubGlobal('fetch', fetch)
    expect(await uploadFile(new File([PNG], 'x.png'), 'image')).toEqual({ data: stored, error: null })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/files')
    expect(init.method).toBe('POST')
    expect((init.body as FormData).get('file')).toBeInstanceOf(File)

    // an API error is shown by its code, with the text from lib/texts.ts (the server's message is the fallback)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'TOO_MANY_FILES', message: 'server text' }, { status: 409 })))
    expect((await uploadFile(new File([PNG], 'x.png'))).error).toMatchObject({ code: 'TOO_MANY_FILES', message: texts.errors.byCode.TOO_MANY_FILES })
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'SOMETHING_NEW', message: 'server text' }, { status: 400 })))
    expect((await uploadFile(new File([PNG], 'x.png'))).error).toMatchObject({ message: 'server text' })
  })
})
