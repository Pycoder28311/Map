import { BookmarkIcon, BookmarkedIcon } from '../../../components/ui/icons/icons'
import Button from '../../../components/ui/buttons/Button'
import { useSaved } from './savedStore'

/** Save, for a reader of the article (in Private / Public's place): puts it in their saved list, or takes it out */
export default function SaveButton({ panelKey }: { panelKey: string }) {
  const [saved, setSaved] = useSaved(panelKey)
  return (
    <Button variant={saved ? 'primary' : 'underline'} size="sm" icon={saved ? BookmarkedIcon : BookmarkIcon} aria-pressed={saved} onClick={() => setSaved(!saved)}>
      {saved ? 'Saved' : 'Save'}
    </Button>
  )
}
