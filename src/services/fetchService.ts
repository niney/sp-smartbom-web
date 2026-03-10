import { ensureAuth, clearToken, redirectToLogin } from './authService'

export async function authFetch(url: string | URL, init?: RequestInit): Promise<Response> {
  const token = await ensureAuth()
  const headers = new Headers(init?.headers)
  headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(url, { ...init, headers })

  if (res.status === 401) {
    clearToken()
    const retryToken = await ensureAuth()
    headers.set('Authorization', `Bearer ${retryToken}`)
    const retry = await fetch(url, { ...init, headers })
    if (retry.status === 401) {
      redirectToLogin()
      return new Promise(() => {})
    }
    return retry
  }

  return res
}
