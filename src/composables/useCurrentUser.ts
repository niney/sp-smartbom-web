import { ref, computed } from 'vue'
import { getToken, clearToken } from '../services/authService'
import { deriveRole, type MemberType, type UserRole, type UserInfo } from '../types/auth'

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

function pickNumber(payload: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    if (typeof payload[key] === 'number') return payload[key] as number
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

  const memberType = (pick(payload, 'member_type', 'memberType') ?? '') as MemberType
  const mbLevel = pickNumber(payload, 'mb_level', 'mbLevel') ?? 1

  user.value = {
    mbId: pick(payload, 'mb_id', 'mbId', 'sub'),
    mbName: pick(payload, 'mb_name', 'mbName', 'name'),
    mbEmail: pick(payload, 'mb_email', 'mbEmail', 'email'),
    mbNo: pickNumber(payload, 'mb_no', 'mbNo'),
    memberType,
    mbLevel,
    role: deriveRole(memberType, mbLevel),
  }
}

function logout(): void {
  clearToken()
  window.location.href = `${import.meta.env.VITE_SAMPLEPCB_URL}/bbs/logout.php`
}

const role = computed<UserRole>(() => user.value?.role ?? 'GENERAL')

// 초기 로드
loadUser()

export function useCurrentUser() {
  return { user, role, loadUser, logout }
}
