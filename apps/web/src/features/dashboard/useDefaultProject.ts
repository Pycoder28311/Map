import { useEffect } from 'react'
import { actionsOf } from '../../lib/resource/hooks'
import type { AnyResource } from '../../resources/types'

export const DEFAULT_PROJECT_TITLE = 'My project'

// The users whose default project is on its way, so that two screens showing the Dashboard do not make two
const creating = new Set<string>()

/** There is always a project: a user with none gets one. `missing`: their projects have been read and there are none */
export function useDefaultProject(resource: AnyResource, userId: string | undefined, missing: boolean) {
  useEffect(() => {
    if (!userId || !missing || creating.has(userId)) return
    creating.add(userId)
    void actionsOf(resource)
      .create({ title: DEFAULT_PROJECT_TITLE })
      // Refused (offline, a limit): asked again on the next visit
      .catch(() => {})
      .finally(() => creating.delete(userId))
  }, [resource, userId, missing])
}
