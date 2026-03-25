const SAMPLEPCB_URL = import.meta.env.VITE_SAMPLEPCB_URL
const TOKEN_KEY = 'smartbom_token'
const EXPIRY_KEY = 'smartbom_token_expiry'
const EXPIRY_BUFFER = 30_000 // 30초 버퍼

interface LoginResponse {
  result: boolean
  data: {
    token: string
    expiresIn: number
  }
}

function getStoredToken(): string | null {
  const token = sessionStorage.getItem(TOKEN_KEY)
  const expiry = sessionStorage.getItem(EXPIRY_KEY)
  if (!token || !expiry) return null
  if (Date.now() >= Number(expiry)) {
    clearToken()
    return null
  }
  return token
}

function storeToken(token: string, expiresIn: number): void {
  sessionStorage.setItem(TOKEN_KEY, token)
  sessionStorage.setItem(EXPIRY_KEY, String(Date.now() + expiresIn * 1000 - EXPIRY_BUFFER))
}

export function getToken(): string | null {
  return getStoredToken()
}

export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(EXPIRY_KEY)
}

async function fetchToken(): Promise<string | null> {
  try {
    const res = await fetch(`${SAMPLEPCB_URL}/api/login`, {
      credentials: 'include',
    })
    const json: LoginResponse = await res.json()
    if (json.result && json.data?.token) {
      storeToken(json.data.token, json.data.expiresIn)
      return json.data.token
    }
    return null
  } catch {
    return null
  }
}

export function redirectToLogin(): void {
  const returnUrl = encodeURIComponent(window.location.href)
  window.location.href = `${SAMPLEPCB_URL}/bbs/login.php?url=${returnUrl}`
}

let pendingAuth: Promise<string | null> | null = null

export async function ensureAuth(): Promise<string> {
  const stored = getStoredToken()
  if (stored) return stored

  if (!pendingAuth) {
    pendingAuth = fetchToken().finally(() => { pendingAuth = null })
  }

  const token = await pendingAuth
  if (!token) {
    redirectToLogin()
    return new Promise(() => {}) // 리다이렉트 중 — never resolves
  }
  return token
}
