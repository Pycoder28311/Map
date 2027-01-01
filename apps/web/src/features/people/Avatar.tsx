import type { Author } from '@map/shared'
import { placeholderArt } from '../objects/placeholderArt'
import { initialsOf } from './initials'

/** A person's round picture (`square`: a square one, as on the profile page): theirs, or their initials on a colour made from their id */
export default function Avatar({ person, size = 'size-6', square = false }: { person: Author; size?: string; square?: boolean }) {
  const shape = square ? 'rounded-(--corner-lg)' : 'rounded-full'
  if (person.image) return <img src={person.image} alt="" referrerPolicy="no-referrer" className={`shrink-0 ${shape} object-cover ${size}`} />
  return (
    <span aria-hidden style={placeholderArt(person.id)} className={`inline-flex shrink-0 items-center justify-center ${shape} text-small font-medium text-fg ${size}`}>
      {initialsOf(person)}
    </span>
  )
}
