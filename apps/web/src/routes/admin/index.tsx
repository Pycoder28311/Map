import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Messages } from '../../components/Messages'
import { api } from '../../lib/api'
import { authClient, errorMessage, useSession } from '../../lib/auth-client'
import { useAction } from '../../lib/use-action'

// /admin — loaded only when an active admin opens it (main.tsx: lazy + RequireAdmin).
// Every action here is checked again by the server (requireAdmin / Better Auth's admin endpoints).

const PAGE = 20

export default function AdminHome() {
  return (
    <main>
      <p>
        <Link to="/">Home</Link> · <Link to="/auth/account">Your account</Link> · <Link to="/admin/demo-announcements">Announcements (demo)</Link>
      </p>
      <h1>Admin</h1>
      <Users />
      <AuditLog />
    </main>
  )
}

function Users() {
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const a = useAction()
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const users = useQuery({
    queryKey: ['admin-users', search, offset],
    queryFn: async () => {
      const { data, error } = await authClient.admin.listUsers({
        query: {
          limit: PAGE,
          offset,
          sortBy: 'createdAt',
          sortDirection: 'desc',
          ...(search ? { searchField: 'email' as const, searchOperator: 'contains' as const, searchValue: search } : {}),
        },
      })
      if (error) throw new Error(errorMessage(error) ?? '')
      return data
    },
  })
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-audit'] }),
    ])

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setOffset(0)
    setSearch(String(new FormData(e.currentTarget).get('q') ?? '').trim())
  }

  async function act(question: string, fn: () => Promise<{ error: { message?: string } | null }>, done: string) {
    if (!window.confirm(question)) return
    await a.run(fn, done)
    await refresh()
  }

  const total = users.data?.total ?? 0
  return (
    <section>
      <h2>Users</h2>
      <form onSubmit={onSearch}>
        <label>
          Email contains <input name="q" defaultValue={search} maxLength={100} />
        </label>{' '}
        <button type="submit">Search</button>
      </form>
      {users.isPending && <p>Loading…</p>}
      {users.error && <p role="alert">{users.error.message}</p>}
      <table>
        <thead>
          <tr>
            <th>Email</th>
            <th>Name</th>
            <th>Role</th>
            <th>Status</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.data?.users.map((u) => {
            const isSelf = u.id === session?.user.id
            const isAdmin = u.role === 'admin'
            return (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.name}</td>
                <td>{u.role ?? 'user'}</td>
                <td>{u.banned ? `banned${u.banReason ? ` (${u.banReason})` : ''}` : 'active'}</td>
                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                <td>
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        disabled={a.busy}
                        onClick={() =>
                          act(
                            isAdmin ? `Remove admin from ${u.email}?` : `Make ${u.email} an admin?`,
                            () => authClient.admin.setRole({ userId: u.id, role: isAdmin ? 'user' : 'admin' }),
                            'Role changed.',
                          )
                        }
                      >
                        {isAdmin ? 'Remove admin' : 'Make admin'}
                      </button>{' '}
                      {u.banned ? (
                        <button
                          type="button"
                          disabled={a.busy}
                          onClick={() => act(`Unban ${u.email}?`, () => authClient.admin.unbanUser({ userId: u.id }), 'Unbanned.')}
                        >
                          Unban
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={a.busy}
                          onClick={() =>
                            act(
                              `Ban ${u.email}? They are signed out everywhere and can't sign in.`,
                              () => authClient.admin.banUser({ userId: u.id }),
                              'Banned.',
                            )
                          }
                        >
                          Ban
                        </button>
                      )}{' '}
                      <button
                        type="button"
                        disabled={a.busy}
                        onClick={() =>
                          act(`Sign ${u.email} out of every device?`, () => authClient.admin.revokeUserSessions({ userId: u.id }), 'Signed out.')
                        }
                      >
                        Sign out everywhere
                      </button>
                    </>
                  )}
                  {isSelf && 'you'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>
        <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
          Previous
        </button>{' '}
        {total > 0 && `${offset + 1}–${Math.min(offset + PAGE, total)} of ${total}`}{' '}
        <button type="button" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
          Next
        </button>
      </p>
      <Messages error={a.error} info={a.info} />
    </section>
  )
}

function AuditLog() {
  const log = useInfiniteQuery({
    queryKey: ['admin-audit'],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      parseResponse(api.api.admin['audit-log'].$get({ query: { limit: '20', ...(pageParam ? { before: String(pageParam) } : {}) } })),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  })
  const items = log.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <section>
      <h2>Audit log (last 12 months)</h2>
      {log.isPending && <p>Loading…</p>}
      {log.error && <p role="alert">{log.error.message}</p>}
      <ul>
        {items.map((e) => (
          <li key={e.id}>
            {new Date(e.createdAt).toLocaleString()} — {e.actorEmail ?? 'deleted admin'} — {e.action} {e.target}
            {e.targetId && ` ${e.targetId}`}
            {e.changes && ` ${e.changes}`} — {e.ip ?? '?'}
          </li>
        ))}
      </ul>
      {items.length === 0 && !log.isPending && <p>Nothing yet.</p>}
      {log.hasNextPage && (
        <button type="button" disabled={log.isFetchingNextPage} onClick={() => log.fetchNextPage()}>
          Load more
        </button>
      )}
    </section>
  )
}
