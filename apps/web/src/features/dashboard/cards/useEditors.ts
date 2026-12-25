import { useEffect, useState } from 'react'
import { editorCounts } from '../../../lib/api/rights'
import { authClient } from '../../../lib/auth-client'

/** The counts are asked for once for all the cards on screen, and again after this long (ms) */
const FRESH_MS = 60_000
let asked: { user: string; at: number; counts: Promise<Map<string, number>> } | null = null

function countsFor(user: string) {
  if (!asked || asked.user !== user || Date.now() - asked.at > FRESH_MS) {
    const counts = editorCounts()
      .then((items) => new Map(items.map((i) => [i.id, i.editors])))
      .catch(() => {
        // (the cards just show no names; the next one asks again)
        asked = null
        return new Map<string, number>()
      })
    asked = { user, at: Date.now(), counts }
  }
  return asked.counts
}

/** An article card's editors, when it is mine and others edit it too: my name (the owner's, the first) and how many others */
export function useEditors(id: string | null): { first: string; others: number } | null {
  const { data: session } = authClient.useSession()
  const user = session?.user.id
  const name = session?.user.name
  const [others, setOthers] = useState(0)
  useEffect(() => {
    if (!id || !user) return
    let gone = false
    void countsFor(user).then((counts) => {
      if (!gone) setOthers(counts.get(id) ?? 0)
    })
    return () => {
      gone = true
    }
  }, [id, user])
  return others > 0 && name ? { first: name, others } : null
}
