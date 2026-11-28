import { useState } from 'react'
import { LuKeyRound, LuUsers } from 'react-icons/lu'
import { useNavigate } from 'react-router-dom'
import Button from '../../components/ui/buttons/Button'
import ProfilePanel from '../../components/ui/ProfilePanel'
import { authClient } from '../../lib/auth-client'
import PasswordForm from './PasswordForm'

/**
 * Account (docs/plans/42): Change password shows the form under it (the current password, the new one twice, Save / Cancel); Change
 * account signs out and opens the sign-in page with the email field empty, ready for another account
 */
export default function AccountSection({ id, email }: { id?: string; email: string }) {
  const navigate = useNavigate()
  const [password, setPassword] = useState(false)
  const [switching, setSwitching] = useState(false)

  const changeAccount = async () => {
    setSwitching(true)
    await authClient.signOut()
    navigate('/sign-in', { replace: true })
  }

  return (
    <ProfilePanel id={id} title="Account" aria-label="Account" className="scroll-mt-20">
      <div className="flex flex-wrap gap-3">
        <Button tone="gray" icon={LuKeyRound} aria-expanded={password} onClick={() => setPassword(!password)}>
          Change password
        </Button>
        <Button tone="gray" icon={LuUsers} disabled={switching} onClick={() => void changeAccount()}>
          {switching ? 'Signing out…' : 'Change account'}
        </Button>
      </div>
      {password && (
        <div className="max-w-[28rem]">
          <PasswordForm email={email} onCancel={() => setPassword(false)} />
        </div>
      )}
    </ProfilePanel>
  )
}
