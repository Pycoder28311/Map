// The objects section's tabs (docs/plans/42): the chosen one is the panel's title, the four others are the buttons under it. A click on a
// button puts its tab in the title and the old title in that button's place (the same slot), so the buttons keep their places.

export const OBJECT_TABS = ['saved', 'liked', 'comments', 'public', 'shared'] as const
export type ObjectTab = (typeof OBJECT_TABS)[number]

export const TAB_LABEL: Record<ObjectTab, string> = { saved: 'Saved', liked: 'Liked', comments: 'Comments', public: 'Public', shared: 'Shared' }

export type Tabs = { current: ObjectTab; slots: ObjectTab[] }

export const startTabs = (current: ObjectTab = 'saved'): Tabs => ({ current, slots: OBJECT_TABS.filter((t) => t !== current) })

/** The tab of slot `slot` becomes the title; the title goes to that slot */
export function swapTab(tabs: Tabs, slot: number): Tabs {
  const chosen = tabs.slots[slot]
  if (chosen === undefined) return tabs
  return { current: chosen, slots: tabs.slots.map((t, i) => (i === slot ? tabs.current : t)) }
}
