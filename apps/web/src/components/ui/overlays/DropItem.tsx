import type { ComponentProps, ReactNode } from 'react'
import type { PlainIcon } from '../icons/IconSlot'

type Props = ComponentProps<'button'> & { icon?: PlainIcon; children: ReactNode }

/** An option in the look of the ⋯ menus (styles/buttons.css .ui-drop-item), for a list that is not a TreeMenu (the profile's) */
export default function DropItem({ icon: Icon, className = '', children, ...button }: Props) {
  return (
    <button type="button" className={`ui-drop-item ${className}`} {...button}>
      {Icon && <Icon aria-hidden />}
      {children}
    </button>
  )
}
