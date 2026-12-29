import AuthLayout from '../../components/layout/AuthLayout'
import ButtonLink from '../../components/ui/buttons/ButtonLink'
import DownloadIcon from '../../components/ui/icons/DownloadIcon'
import { FootLink, OrDivider } from '../../features/auth/AuthParts'
import { useSession } from '../../lib/auth-client'
import { texts } from '../../lib/texts'

/** / — the front door, on the sign-in pages' card: in (or to the Dashboard when signed in), a new account, and the desktop app */
export default function HomePage() {
  const { data: session, isPending } = useSession()

  return (
    <AuthLayout title="Cosmos">
      {/* Nothing until the session is known, so the card never offers Login to someone signed in */}
      {!isPending &&
        (session ? (
          <ButtonLink to="/dashboard">Go to dashboard</ButtonLink>
        ) : (
          <ButtonLink to="/auth/sign-in">{texts.signIn.title}</ButtonLink>
        ))}
      <OrDivider />
      <ButtonLink
        tone="gray"
        icon={DownloadIcon}
        iconAnimation="download"
        href="https://github.com/Pycoder28311/Map/releases/download/test01/app-0.1.0-1.x86_64.rpm"
      >
        Download Map for Fedora
      </ButtonLink>
      {!isPending && !session && (
        <FootLink question={texts.signIn.noAccount} to="/auth/sign-up">
          {texts.signIn.createOne}
        </FootLink>
      )}
    </AuthLayout>
  )
}
