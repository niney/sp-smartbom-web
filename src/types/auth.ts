import 'vue-router'

export type MemberType = '' | '기업' | '파트너' | '일반' | 'MASTER_DEALER'

export type UserRole = 'ADMIN' | 'PARTNER' | 'GENERAL'

export interface UserInfo {
  mbId: string | null
  mbName: string | null
  mbEmail: string | null
  memberType: MemberType
  mbLevel: number
  role: UserRole
}

export function deriveRole(memberType: MemberType, mbLevel: number): UserRole {
  if (mbLevel === 10) return 'ADMIN'
  // 마스터딜러는 일단 관리자와 동일하게 취급(메뉴/라우트 전체 노출)
  if (memberType === 'MASTER_DEALER') return 'ADMIN'
  if (memberType === '파트너' || memberType === '기업') return 'PARTNER'
  return 'GENERAL'
}

export const ROLE_DEFAULT_ROUTE: Record<UserRole, string> = {
  ADMIN: '/quote',
  PARTNER: '/rfq-history',
  GENERAL: '/access-denied',
}

declare module 'vue-router' {
  interface RouteMeta {
    requiredRoles?: UserRole[]
  }
}
