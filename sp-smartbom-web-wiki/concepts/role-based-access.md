# 역할 기반 접근

## 네 가지 역할

| 역할 | 파생 조건 | 기본 라우트 | 접근 범위 |
|------|----------|------------|----------|
| **ADMIN** | `mbLevel === 10` | `/quote` | 모든 라우트 접근 가능 |
| **MASTER_DEALER** | `memberType === 'MASTER_DEALER'` | `/rfq-history` | RFQ 내역/상세, 발주 내역/상세, 물류/선적 + PCB RFQ/발주/물류 (관리자 화면 일부 + 협력사 화면 일부의 하이브리드) |
| **PARTNER** | `memberType === '파트너'` 또는 `'기업'` | `/rfq-history` | RFQ 내역, 발주 내역, 물류/선적 + PCB RFQ/발주/물류 (협력사 화면) |
| **GENERAL** | 그 외 전부 | `/access-denied` | 접근 불가 (차단) |

> `MASTER_DEALER`는 한때 ADMIN으로 임시 매핑됐다가 정식 역할로 분리됐다. 백엔드 단건 식별은
> `g5_member.mb_1 === 'MASTER_DEALER'`. 중개 구조는 [마스터딜러](../topics/master-dealer.md)·
> [마스터딜러 중개 구조](master-dealer-intermediation.md) 참조.

## 작동 방식

1. **역할 파생**은 `deriveRole()` (`src/types/auth.ts`)에서 JWT 페이로드의 `member_type`과 `mb_level` 필드로 수행.
2. **라우트 가드** (`router.beforeEach`)가 `route.meta.requiredRoles`와 현재 역할을 비교.
3. **기본 거부:** `requiredRoles`가 없는 라우트는 역할의 기본 라우트로 리다이렉트.
4. **화면 전환:** 일부 라우트(RFQ 내역, 발주 내역)는 역할에 따라 다른 Vue 컴포넌트를 동적 import.

## 메뉴 가시성

`SideNav.vue`가 역할별로 메뉴 항목을 필터링:
- ADMIN은 모든 메뉴 그룹 표시
- PARTNER는 `roles: ['PARTNER']`로 표시된 항목만 표시 (RFQ 내역, 발주 내역, 물류/선적)
- GENERAL은 레이아웃에 도달하지 못함 (AccessDenied로 리다이렉트)

## 역할 교대 진행 (물류/선적)

대부분의 화면은 역할을 **라우트/메뉴 게이팅**으로만 분리하지만, [물류/선적](../topics/shipment.md)은 한 단계 더 나아가 **같은 화면 안에서 ADMIN↔PARTNER가 번갈아 진행**하는 협업 흐름을 쓴다(`actorForStatus`로 단계별 주체 결정: 선적 요청=협력사, 선적=관리자 등). 단, 이 단계 주체 검증은 **프론트에서만** 이뤄지고 백엔드는 인증만 한다 — 역할 게이팅이 화면 진입에는 강제되지만 mutation 단계 순서에는 강제되지 않는 점이 다른 모듈과의 차이다.

## 마스터딜러의 양면 역할 (`forcedRole`)

[마스터딜러](../topics/master-dealer.md)는 단일 역할이지만 **발주서 트랙에 따라 행동이 뒤바뀐다.** 물류/선적에서 자기 POD(관리자와의 건)에선 *협력사* 역할(선적요청·국내도착), 하위 POD(협력사와의 건)에선 *관리자* 역할(선적·통관·완료)로 동작한다. `ShipmentTracking.vue`가 선택한 발주서의 `parent_mb_no === 내 mb_no`인지로 `forcedRole`(ADMIN/PARTNER)을 정해 `ShipmentDocBoard`→`ShipmentPanel`에 내려준다. 즉 역할 교대가 *주체 간*이 아니라 *한 주체 안에서* 일어나는 변형이다. PCB 물류(`PcbShipmentTracking`→`PcbShipmentDocBoard`)도 동일한 forcedRole 체인을 쓴다 — [PCB 협력사 흐름](../topics/pcb-partner-order.md).

## 관련 토픽

- [라우팅 & 인증](../topics/routing-auth.md) — 구현 상세
- [물류/선적](../topics/shipment.md) — 역할 교대 진행의 실제 사례
- [마스터딜러](../topics/master-dealer.md) — 양면 역할·2단 중개
- [SSO 인증](sso-auth.md) — 사용자가 역할을 부여받는 과정
