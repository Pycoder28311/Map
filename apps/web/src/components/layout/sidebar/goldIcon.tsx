import type { ComponentProps } from 'react'
import type { ButtonIcon } from '../../ui/icons/IconSlot'

/** The objects whose icon is gold in the sidebar (their panel types) */
const GOLD_TYPES = ['map', 'article']
const made = new Map<ButtonIcon, ButtonIcon>()

/** A sidebar row's icon: a map's or an article's in the Create buttons' gold, any other as it is */
export function sidebarIcon(type: string, Icon: ButtonIcon): ButtonIcon {
  if (!GOLD_TYPES.includes(type)) return Icon
  let Gold = made.get(Icon)
  // One component for each icon, so a row's icon is not mounted again at every render
  if (!Gold) {
    Gold = (props: ComponentProps<ButtonIcon>) => <Icon {...props} className={`${props.className ?? ''} text-create-gold`} />
    made.set(Icon, Gold)
  }
  return Gold
}
