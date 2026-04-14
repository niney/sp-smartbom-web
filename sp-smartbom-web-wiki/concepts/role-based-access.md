# 역할 기반 접근

## 세 가지 역할

| 역할 | 파생 조건 | 기본 라우트 | 접근 범위 |
|------|----------|------------|----------|
| **ADMIN** | `mbLevel === 10` | `/quote` | 모든 라우트 접근 가능 |
| **PARTNER** | `memberType === '파트너'` 또는 `'기업'` | `/rfq-history` | RFQ 내역, 발주 내역 (협력사 화면) |
| **GENERAL** | 그 외 전부 | `/access-denied` | 접근 불가 (차단) |

## 작동 방식

1. **역할 파생**은 `deriveRole()` (`src/types/auth.ts`)에서 JWT 페이로드의 `member_type`과 `mb_level` 필드로 수행.
2. **라우트 가드** (`router.beforeEach`)가 `route.meta.requiredRoles`와 현재 역할을 비교.
3. **기본 거부:** `requiredRoles`가 없는 라우트는 역할의 기본 라우트로 리다이렉트.
4. **화면 전환:** 일부 라우트(RFQ 내역, 발주 내역)는 역할에 따라 다른 Vue 컴포넌트를 동적 import.

## 메뉴 가시성

`SideNav.vue`가 역할별로 메뉴 항목을 필터링:
- ADMIN은 모든 메뉴 그룹 표시
- PARTNER는 `roles: ['PARTNER']`로 표시된 항목만 표시 (RFQ 내역, 발주 내역)
- GENERAL은 레이아웃에 도달하지 못함 (AccessDenied로 리다이렉트)

## 관련 토픽

- [라우팅 & 인증](../topics/routing-auth.md) — 구현 상세
- [SSO 인증](sso-auth.md) — 사용자가 역할을 부여받는 과정
