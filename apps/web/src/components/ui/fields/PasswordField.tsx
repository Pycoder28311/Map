import { useId, useState, type InputHTMLAttributes } from 'react'
import { texts } from '../../../lib/texts'
import IconButton from '../buttons/IconButton'
import { HidePasswordIcon, ShowPasswordIcon } from '../icons/icons'
import { FIELD_INPUT } from './fieldStyles'
import InputBox from './InputBox'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> & { label: string }

/** TextField for a password: an eye at its right end shows and hides what is typed */
export default function PasswordField({ label, className = '', ...input }: Props) {
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    // (not one label around all of it, as TextField: the eye's name would become part of the input's)
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="self-start text-small text-fg-muted">
        {label}
      </label>
      <InputBox as="div" row={false} className="flex h-(--field-h) items-center justify-between pe-sm">
        <input {...input} id={id} type={shown ? 'text' : 'password'} className={`${FIELD_INPUT} self-stretch px-(--field-px)`} />
        <IconButton
          icon={shown ? HidePasswordIcon : ShowPasswordIcon}
          label={shown ? texts.signIn.hidePassword : texts.signIn.showPassword}
          onClick={() => setShown(!shown)}
          iconClassName="size-[18px]!"
          // a square with the same space above, below and right of it: the eye is centred in the input's end
          className="ui-hover-plain size-[calc(var(--field-h)-2*var(--spacing-sm))]! shrink-0"
        />
      </InputBox>
    </div>
  )
}
