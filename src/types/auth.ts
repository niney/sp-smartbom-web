import 'vue-router'
import type { AppMode } from '../composables/useAppMode'

export type MemberType = '' | '기업' | '파트너' | '일반' | 'MASTER_DEALER'

export type UserRole = 'ADMIN' | 'MASTER_DEALER' | 'PARTNER' | 'GENERAL'

export interface UserInfo {
  mbId: string | null
  mbName: string | null
  mbEmail: string | null
  mbNo: number | null
  memberType: MemberType
  mbLevel: number
  role: UserRole
}

export function deriveRole(memberType: MemberType, mbLevel: number): UserRole {
  if (mbLevel === 10) return 'ADMIN'
  // 마스터딜러: 관리자↔협력사 사이의 중개 계층 (자기에게 온 요청을 받고, 하위 협력사에 재요청)
  if (memberType === 'MASTER_DEALER') return 'MASTER_DEALER'
  if (memberType === '파트너' || memberType === '기업') return 'PARTNER'
  return 'GENERAL'
}

export const ROLE_DEFAULT_ROUTE: Record<UserRole, string> = {
  ADMIN: '/bom-review',
  MASTER_DEALER: '/rfq-history',
  PARTNER: '/rfq-history',
  GENERAL: '/access-denied',
}

// 역할 + 앱 모드(BOM/PCB)를 함께 반영한 기본 경로.
// 첫 진입/기본 리다이렉트가 마지막 모드를 기억하도록 하는 단일 소스.
export function defaultRouteFor(role: UserRole, mode: AppMode): string {
  switch (role) {
    case 'ADMIN':
      return mode === 'PCB' ? '/pcb-review' : '/bom-review'
    case 'MASTER_DEALER':
    case 'PARTNER':
      return mode === 'PCB' ? '/pcb-rfq-history' : '/rfq-history'
    default:
      return '/access-denied'
  }
}

declare module 'vue-router' {
  interface RouteMeta {
    requiredRoles?: UserRole[]
  }
}
