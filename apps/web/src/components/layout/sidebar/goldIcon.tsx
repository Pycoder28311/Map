import type { ComponentProps } from 'react'
import type { ButtonIcon } from '../../ui/icons/IconSlot'

/** The objects whose icon is gold in the sidebar (their panel types) */
const GOLD_TYPES = ['map', 'article']
const made = new Map<ButtonIcon, ButtonIcon>()

/** The gold of the sidebar's icons: the Create buttons' one, a little greyed */
export const SIDEBAR_GOLD = 'text-[color-mix(in_srgb,var(--create-gold)_72%,#958f84)]'

/** A sidebar row's icon: a map's or an article's in a soft gold, any other white */
export function sidebarIcon(type: string, Icon: ButtonIcon): ButtonIcon {
  // (a kind of object has its own icon component, so one colour each)
  let Gold = made.get(Icon)
  // One component for each icon, so a row's icon is not mounted again at every render
  if (!Gold) {
    const colour = GOLD_TYPES.includes(type) ? SIDEBAR_GOLD : 'text-fg'
    Gold = (props: ComponentProps<ButtonIcon>) => <Icon {...props} className={`${props.className ?? ''} ${colour}`} />
    made.set(Icon, Gold)
  }
  return Gold
}
