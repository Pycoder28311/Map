import type { ComponentProps, ReactNode } from 'react'
import { iconButtonClass, type ButtonSize, type IconButtonVariant } from './buttonStyles'
import { ICON_EFFECT_GROUP, iconEffectClass, type IconEffects } from '../icons/iconEffects'
import type { PlainIcon } from '../icons/IconSlot'

type Props = Omit<ComponentProps<'button'>, 'children'> & IconEffects & {
  /** Required: screen-reader name and tooltip, since there is no visible text */
  label: string
  /** Its look (buttonStyles.ts ICON_LOOK): ghost (default), selected, secondary, primary, text */
  variant?: IconButtonVariant
  size?: ButtonSize
  /** A brighter icon (near white) with no background: the navbar's menu button */
  bright?: boolean
  /** A bigger icon in a button as tall as a normal one (the navbar's zoom button) */
  bigIcon?: boolean
  /** A pixel-art square floating over a border (.ui-btn-pixel: the article's tools on its body's left edge) */
  pixel?: boolean
  /** Over a picture: 28px tall, white, a dark background while hovered; may hold a word instead of an icon (.ui-btn-picture) */
  picture?: boolean
  /** In a square bar (the map's title bar), no light line along its bottom while it is on: it shows that by its panel (.ui-btn-noline) */
  noline?: boolean
  /** Its Shade background shows all the time, so it reads over a picture (the buttons around a map's selection: .ui-btn-filled) */
  filled?: boolean
} & (
    | { icon: PlainIcon; /** Extra classes of the icon (e.g. its own animation) */ iconClassName?: string; children?: never }
    /** An icon of its own (e.g. one that changes with a state): sized by the button */
    | { icon?: never; iconClassName?: never; children: ReactNode }
  )

/** Square button with only an icon, e.g. the panel actions. Hover/click effects: on unless turned off */
export default function IconButton({
  icon: Icon,
  iconClassName = '',
  label,
  variant = 'ghost',
  size,
  bright,
  bigIcon,
  pixel,
  picture,
  noline,
  filled,
  type = 'button',
  className = '',
  hoverEffect,
  clickEffect,
  children,
  ...button
}: Props) {
  const icon = Icon ? <Icon className={`${iconEffectClass({ hoverEffect, clickEffect })} ${iconClassName}`} /> : children
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={iconButtonClass(variant, `${ICON_EFFECT_GROUP} ${bright ? 'ui-btn-bright' : ''} ${bigIcon ? 'ui-btn-big-icon' : ''} ${pixel ? 'ui-btn-pixel' : ''} ${picture ? 'ui-btn-picture' : ''} ${noline ? 'ui-btn-noline' : ''} ${filled ? 'ui-btn-filled' : ''} ${className}`, size)}
      {...button}
    >
      {variant === 'secondary' ? <span className="ui-btn-stone-face">{icon}</span> : icon}
    </button>
  )
}
