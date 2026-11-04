import { createNoteSchema } from '@backendformat/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { parseResponse } from 'hono/client'
import { api } from '../lib/api'
import { signIn, signOut, signUp, useSession } from '../lib/auth-client'

// Example page: Better Auth (email + password) and the typed /api/notes routes (Drizzle + D1)
export default function Account() {
  const { data: session, isPending } = useSession()

  return (
    <main className="mx-auto max-w-xl space-y-8 p-6 text-left">
      <Link to="/" className="text-sm underline">
        ← Home
      </Link>
      {isPending ? <p>Loading…</p> : session ? <SignedIn name={session.user.name} /> : <AuthForm />}
    </main>
  )
}

function AuthForm() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email'))
    const password = String(form.get('password'))
    const { error } =
      mode === 'sign-up'
        ? await signUp.email({ email, password, name: String(form.get('name')) })
        : await signIn.email({ email, password })
    if (error) setError(error.message ?? 'Something went wrong')
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <h1 className="text-2xl font-semibold">{mode === 'sign-in' ? 'Sign in' : 'Create account'}</h1>
      {mode === 'sign-up' && <input name="name" placeholder="Name" required className="w-full rounded border p-2" />}
      <input name="email" type="email" placeholder="Email" required className="w-full rounded border p-2" />
      <input
        name="password"
        type="password"
        placeholder="Password (8+ characters)"
        minLength={8}
        required
        className="w-full rounded border p-2"
      />
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" className="rounded bg-black px-4 py-2 text-white">
          {mode === 'sign-in' ? 'Sign in' : 'Sign up'}
        </button>
        <button type="button" className="underline" onClick={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>
          {mode === 'sign-in' ? 'Need an account?' : 'Have an account?'}
        </button>
      </div>
    </form>
  )
}

function SignedIn({ name }: { name: string }) {
  const queryClient = useQueryClient()
  const notes = useQuery({ queryKey: ['notes'], queryFn: () => parseResponse(api.api.notes.$get()) })
  const [error, setError] = useState<string | null>(null)

  const addNote = useMutation({
    mutationFn: (json: { title: string; body: string }) => parseResponse(api.api.notes.$post({ json })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
  })
  const deleteNote = useMutation({
    mutationFn: (id: string) => parseResponse(api.api.notes[':id'].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
  })

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const form = new FormData(formEl)
    // The same zod schema the API validates with (packages/shared)
    const parsed = createNoteSchema.safeParse({ title: form.get('title'), body: form.get('body') })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Invalid note')
    setError(null)
    addNote.mutate(parsed.data, { onSuccess: () => formEl.reset() })
  }

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Hi, {name}</h1>
        <button className="underline" onClick={() => signOut()}>
          Sign out
        </button>
      </div>

      <form onSubmit={onSubmit} className="space-y-2">
        <input name="title" placeholder="Note title" className="w-full rounded border p-2" />
        <textarea name="body" placeholder="Note" className="w-full rounded border p-2" />
        {error && <p className="text-red-600">{error}</p>}
        <button type="submit" disabled={addNote.isPending} className="rounded bg-black px-4 py-2 text-white">
          Add note
        </button>
      </form>

      {notes.isPending && <p>Loading notes…</p>}
      {notes.error && <p className="text-red-600">{notes.error.message}</p>}
      <ul className="space-y-2">
        {notes.data?.map((n) => (
          <li key={n.id} className="flex items-start justify-between rounded border p-3">
            <div>
              <p className="font-medium">{n.title}</p>
              {n.body && <p className="text-sm opacity-80">{n.body}</p>}
            </div>
            <button className="text-sm underline" onClick={() => deleteNote.mutate(n.id)}>
              Delete
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
