import Button from '../../components/ui/buttons/Button'
import { setTexture, TEXTURES, useTextureName, type TextureName } from './textures'

/** A button per texture pack (textures.ts), the picked one underlined. Dark theme only, as the textures are */
export default function TexturePicker({ className = '' }: { className?: string }) {
  const picked = useTextureName()
  return (
    <div role="group" aria-label="Background texture" className={`hidden flex-wrap justify-end gap-2 dark:flex ${className}`}>
      {(Object.keys(TEXTURES) as TextureName[]).map((name) => (
        <Button key={name} variant="underline" size="sm" aria-pressed={picked === name} onClick={() => setTexture(name)}>
          {TEXTURES[name].label}
        </Button>
      ))}
    </div>
  )
}
