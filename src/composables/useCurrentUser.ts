import { ref } from 'vue'
import { getToken, clearToken } from '../services/authService'

interface UserInfo {
  mbId: string | null
  mbName: string | null
  mbEmail: string | null
}

const user = ref<UserInfo | null>(null)

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const base64 = token.split('.')[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/')
    return JSON.parse(atob(base64))
  } catch {
    return null
  }
}

function pick(payload: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    if (typeof payload[key] === 'string' && payload[key]) return payload[key] as string
  }
  return null
}

function loadUser(): void {
  const token = getToken()
  if (!token) {
    user.value = null
    return
  }
  const payload = decodeJwtPayload(token)
  if (!payload) {
    user.value = null
    return
  }
  user.value = {
    mbId: pick(payload, 'mb_id', 'mbId', 'sub'),
    mbName: pick(payload, 'mb_name', 'mbName', 'name'),
    mbEmail: pick(payload, 'mb_email', 'mbEmail', 'email'),
  }
}

function logout(): void {
  clearToken()
  window.location.href = `${import.meta.env.VITE_SAMPLEPCB_URL}/bbs/logout.php`
}

// 초기 로드
loadUser()

export function useCurrentUser() {
  return { user, loadUser, logout }
}
