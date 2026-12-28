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
      <InputBox as="div" row={false} className="flex h-(--field-h) items-center justify-between pe-base">
        <input {...input} id={id} type={shown ? 'text' : 'password'} className={`${FIELD_INPUT} self-stretch px-(--field-px)`} />
        <IconButton
          icon={shown ? HidePasswordIcon : ShowPasswordIcon}
          label={shown ? texts.signIn.hidePassword : texts.signIn.showPassword}
          onClick={() => setShown(!shown)}
          iconClassName="size-[18px]!"
          className="ui-hover-plain shrink-0"
        />
      </InputBox>
    </div>
  )
}
