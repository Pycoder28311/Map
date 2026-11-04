import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'

// Small shared building blocks so every auth page looks the same

export function Page({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <main className={`mx-auto ${wide ? 'max-w-2xl' : 'max-w-sm'} space-y-6 px-4 py-10 text-left`}>
      <Link to="/" className="text-sm underline">
        ← Home
      </Link>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  )
}

export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input {...props} className="w-full rounded border border-gray-300 bg-transparent p-2" />
    </label>
  )
}

export function Button({ secondary, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return (
    <button
      {...props}
      className={`rounded px-4 py-2 disabled:opacity-50 ${
        secondary ? 'border border-gray-300' : 'bg-black text-white dark:bg-white dark:text-black'
      } ${props.className ?? ''}`}
    />
  )
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info'; children: ReactNode }) {
  if (!children) return null
  return (
    <p role={kind === 'error' ? 'alert' : 'status'} className={kind === 'error' ? 'text-red-600' : 'text-green-700'}>
      {children}
    </p>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded border border-gray-200 p-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}
