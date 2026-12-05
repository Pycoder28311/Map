import DownloadIcon from '../../components/ui/icons/DownloadIcon'
import Button from '../../components/ui/buttons/Button'
import ButtonLink from '../../components/ui/buttons/ButtonLink'
import SeeMoreLink from '../../components/ui/links/SeeMoreLink'
import { useApp } from '../../context/AppContext'

export default function HomePage() {
  const { count, increment } = useApp()

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-16">
      <p className="text-body">Test</p>

      <ButtonLink tone="gray"
       
        icon={DownloadIcon}
        iconAnimation="download"
        href="https://github.com/Pycoder28311/Map/releases/download/test01/app-0.1.0-1.x86_64.rpm"
        className="self-start"
      >
        Download Map for Fedora
      </ButtonLink>

      <div className="flex gap-2">
        <ButtonLink to="/auth/sign-in">Sign in</ButtonLink>
        <ButtonLink variant="underline" to="/auth/sign-up">
          Sign up
        </ButtonLink>
      </div>

      <Button variant="underline" onClick={increment} className="self-start">
        Clicked {count} times
      </Button>

      <SeeMoreLink to="/dashboard">Go to dashboard</SeeMoreLink>
    </main>
  )
}
