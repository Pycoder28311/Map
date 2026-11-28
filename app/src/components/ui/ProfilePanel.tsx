import type { HTMLAttributes, ReactNode, Ref } from 'react'

type Props = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  /** The tab on the top-left corner (the section's name); none: no tab */
  title?: ReactNode
  /** The tab element (the objects section moves it when its tabs swap) */
  titleRef?: Ref<HTMLSpanElement>
  /** At the top right (a search, Explore) */
  actions?: ReactNode
  /** At the top left, when there is no tab (the people section's Followers · Following) */
  start?: ReactNode
  /** Under the content (Previous / Next) */
  footer?: ReactNode
  children: ReactNode
}

/**
 * One section of the profile page (docs/plans/42): a gray panel lifted off the page, a darker plate right and down behind it with a gap
 * between them (`.ui-lifted`, styles/profile.css), its name on a tab on the top-left corner, buttons at the top right, the content and a
 * footer. `className` is for size and layout
 */
export default function ProfilePanel({ title, titleRef, actions, start, footer, children, className = '', ...section }: Props) {
  const top = start !== undefined || actions !== undefined
  return (
    <section {...section} className={`ui-lifted flex flex-col gap-4 px-4 pb-4 sm:px-5 ${title ? 'pt-6' : 'pt-4'} ${className}`}>
      {title && (
        <span ref={titleRef} className="ui-lifted-tab">
          {title}
        </span>
      )}
      {top && (
        <div className={`flex min-h-9 flex-wrap items-center gap-2 ${title ? '-mt-3' : ''}`}>
          {start}
          {actions && <div className="ms-auto flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
      {footer}
    </section>
  )
}
