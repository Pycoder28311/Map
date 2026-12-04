// An old workspace address (`/workspace?panels=note:5`, a bookmark from before database v2) opens what it meant (docs/plans/51 P5):
// its old ids are asked for once, and the address is replaced with the new one. A panel whose id does not resolve is left out; with
// none left, the Dashboard
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { oldKeyOf, translateKeys, translatePanelKey } from '../../lib/legacyIds'
import { panelKey, parsePanelKey, workspaceHref, type WorkspaceLayout } from '../workspace/layout'
import type { PanelRef } from '../workspace/types'

/** True while the address is being translated (show nothing yet) */
export function useLegacyAddress(layout: WorkspaceLayout | null): boolean {
  const navigate = useNavigate()
  const old = layout ? layout.panels.flatMap((p) => oldKeyOf(panelKey(p)) ?? []) : []
  const href = layout ? workspaceHref(layout) : ''
  const [failed, setFailed] = useState<string | null>(null)
  const pending = old.length > 0 && failed !== href

  useEffect(() => {
    if (!layout || !pending) return
    let live = true
    translateKeys(old)
      .then((ids) => {
        if (!live) return
        const panels = layout.panels.flatMap((p): PanelRef[] => {
          const key = translatePanelKey(panelKey(p), ids)
          return key ? [parsePanelKey(key)!] : []
        })
        navigate(panels.length ? workspaceHref({ ...layout, panels }) : '/dashboard', { replace: true })
      })
      .catch((error) => {
        console.error('Could not open the old address', error)
        if (live) setFailed(href)
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href, pending])

  return pending
}
