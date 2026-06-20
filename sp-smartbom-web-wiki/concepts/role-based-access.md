# 역할 기반 접근

## 네 가지 역할

| 역할 | 파생 조건 | 기본 라우트 | 접근 범위 |
|------|----------|------------|----------|
| **ADMIN** | `mbLevel === 10` | `/bom-review` | 모든 라우트 접근 가능 (`/quote`는 폐기됨) |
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

[마스터딜러](../topics/master-dealer.md)는 단일 역할이지만 **발주서 트랙에 따라 행동이 뒤바뀐다.** 물류/선적에서 자기 POD(관리자와의 건)에선 *협력사* 역할(선적요청·국내도착), 하위 POD(협력사와의 건)에선 *관리자* 역할(선적·통관·완료)로 동작한다. `ShipmentTracking.vue`가 선택한 발주서의 `parent_mb_no === 내 mb_no`인지로 `forcedRole`(ADMIN/PARTNER)을 정해 `ShipmentDocBoard`→`ShipmentPanel`에 내려준다. 즉 역할 교대가 *주체 간*이 아니라 *한 주체 안에서* 일어나는 변형이다. PCB 물류는 **선적 그룹 모델**(`PcbShipmentTracking`→`PcbShipmentGroupBoard`)로 같은 forcedRole 체인을 쓰되, 발주서 단위가 아니라 **그룹 단위**로 판정한다 — 그룹의 `receiver_mb_no===내 mb_no`면 ADMIN(받는측), `sender_mb_no===내 mb_no`면 PARTNER(보내는측). (sender,receiver) leg가 곧 parent_mb_no 두-트랙 축이므로 규칙은 BOM과 동형 — [PCB 협력사 흐름](../topics/pcb-partner-order.md)·[마스터딜러 중개 구조](master-dealer-intermediation.md).

## PCB EQ 워크플로 — 발주 단계의 역할 교대 (RECEIVER/ORDERER)

물류뿐 아니라 [PCB 발주](../topics/pcb-partner-order.md)의 **EQ 승인 단계**도 같은 화면 안에서 역할이 교대한다. 단 여기선 ADMIN/PARTNER 대신 발주 관계에서 파생한 **EQ 전용 역할** 쌍을 쓴다:

- **RECEIVER**(수주자=발주서 `mb_no`) — EQ 올림(`eq-request`)·생산 시작/완료.
- **ORDERER**(발주자=관리자) — EQ 승인/반려. 승인자는 마스터딜러 경유 포함 **항상 루트 관리자**.

상태→액션→주체 매핑은 프론트 `pcbEqWorkflow.ts`(`eqActionFor`/`eqRevertFor`)가 단일 진실이고, `PcbEqPanel`이 `myRole`과 현재 상태를 비교해 '내 차례'면 버튼을 활성화한다. **마스터딜러는 EQ에서 다리(bridge)** — 견적 1건=하위 1곳이라 EQ/생산은 하위 발주서에서만 진행하고, 관리자 발주서는 하위 상태를 미러한다. 하위가 멈추면 MD가 `fallback`(RECEIVER이지만 실제 생산자 아님)으로 대신 진행할 수 있되 버튼이 보조 스타일로 약하게 표시된다. forcedRole(물류)이 "한 주체가 트랙 따라 양면"이라면, EQ fallback은 "한 주체가 남의 차례를 대신"이라는 또 다른 변형이다.

> **백엔드 비강제 주의(물류와 공유):** EQ 단계 주체 검증도 서버는 인증(`@JwtAuth`)만 하고 mutation 단계 순서는 강제하지 않는다 — '내 차례' 게이팅은 프론트 책임이다.

## 관련 토픽

- [라우팅 & 인증](../topics/routing-auth.md) — 구현 상세
- [물류/선적](../topics/shipment.md) — 역할 교대 진행의 실제 사례
- [마스터딜러](../topics/master-dealer.md) — 양면 역할·2단 중개
- [SSO 인증](sso-auth.md) — 사용자가 역할을 부여받는 과정
