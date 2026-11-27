import { FILE_ACCEPT, fileUrl, type FileKind } from '@backendformat/shared'
import { useId, useState, type ChangeEvent } from 'react'
import { appConfig } from '../lib/app-config'
import { uploadFile } from '../lib/files'
import { texts } from '../lib/texts'

/**
 * A file picker that uploads right away and gives back the file's KEY (e.g. "<uuid>.jpg"): the value
 * a table column keeps (fileKeySchema). Its address is built here (fileUrl), so it follows wherever
 * the files are served. Images show a preview; documents a link.
 * Nothing is shown while uploads are off (no FILES bucket). Clearing the value doesn't delete the
 * uploaded file: the user's files can be listed and deleted (GET / DELETE /api/files).
 */
export function FileUpload({
  value,
  onChange,
  kind = 'any',
  id,
  describedBy,
}: {
  /** The file's key */
  value: string | null | undefined
  onChange: (key: string | null) => void
  kind?: FileKind | 'any'
  id?: string
  describedBy?: string
}) {
  const fallbackId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!appConfig.uploads) return <span>{texts.files.off}</span>

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // the same file can be picked again
    if (!file) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await uploadFile(file, kind)
    setBusy(false)
    if (err) return setError(err.message ?? texts.files.failed)
    onChange(data!.key)
  }

  const errorId = `${id ?? fallbackId}-upload-error`
  return (
    <span>
      {value && (
        <span>
          {kind === 'document' ? (
            <a href={fileUrl(appConfig.filesUrl!, value)} rel="noopener">
              {texts.files.download}
            </a>
          ) : (
            <img src={fileUrl(appConfig.filesUrl!, value)} alt="" width={160} />
          )}{' '}
          <button type="button" onClick={() => onChange(null)} disabled={busy}>
            {texts.common.remove}
          </button>
          <br />
        </span>
      )}
      <input
        id={id ?? fallbackId}
        type="file"
        accept={FILE_ACCEPT[kind]}
        onChange={onPick}
        disabled={busy}
        aria-busy={busy}
        aria-describedby={[describedBy, error ? errorId : null].filter(Boolean).join(' ') || undefined}
      />
      {busy && <span role="status">{texts.files.uploading}</span>}
      {error && (
        <span id={errorId} role="alert">
          {' '}
          {error}
        </span>
      )}
    </span>
  )
}
