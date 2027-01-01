import { useLocation } from 'react-router-dom'
import type { DeskPage } from '../ui/icons/deskSprites'
import { useWorkspace } from '../../features/workspace/useWorkspace'

/** The pages that are panels, by their panel's type */
const BY_PANEL: Record<string, DeskPage> = { dashboard: 'dashboard', project: 'dashboard', notes: 'notes', article: 'articles', map: 'maps' }

/**
 * Whose tools the navbar shows (DeskStrip): the page's; with more panels open, the first one's. null: a page with none of its own (the profile…),
 * which shows the Dashboard's
 */
export function useDeskPage(): DeskPage | null {
  const { pathname } = useLocation()
  const { layout } = useWorkspace()
  if (pathname === '/inbox') return 'inbox'
  if (pathname === '/explore' || pathname.startsWith('/explore/')) return 'explore'
  return BY_PANEL[layout?.panels[0]?.type ?? ''] ?? null
}
