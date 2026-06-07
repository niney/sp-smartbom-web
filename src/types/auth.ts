import 'vue-router'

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

declare module 'vue-router' {
  interface RouteMeta {
    requiredRoles?: UserRole[]
  }
}
