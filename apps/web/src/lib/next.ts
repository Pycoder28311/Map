/** Only allows same-site paths as "next", so a link can't send users to another website after sign-in */
export function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/account'
}
