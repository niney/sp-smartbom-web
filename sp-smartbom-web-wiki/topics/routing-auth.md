# 라우팅 & 인증

## Purpose

애플리케이션의 라우트 구조, 역할 기반 접근 제어, 사용자 신원 관리를 정의하는 모듈이다. 각 사용자 역할이 접근할 수 있는 페이지를 결정하고, 모든 네비게이션 전에 인증 게이트를 처리한다.

## Architecture

**주요 파일:**
- `src/router/index.ts` — Vue Router 설정 (라우트 정의, 가드, 역할 기반 접근)
- `src/composables/useCurrentUser.ts` — JWT에서 현재 사용자 상태를 관리하는 싱글톤 컴포저블
- `src/composables/useAppMode.ts` — BOM/PCB 앱 모드 토글 상태를 관리하는 싱글톤 컴포저블 (localStorage 영속)
- `src/types/auth.ts` — 역할 타입, 역할 파생 로직, 라우트 메타 타입 확장
- `src/views/AccessDenied.vue` — 접근 권한이 없는 GENERAL 사용자의 폴백 페이지

**라우트 구조:**
```
/access-denied          → AccessDenied (인증 불필요)
/                       → DefaultLayout 래퍼 (기본 진입: /bom-review)
  /bom-review           → BomReviewList (ADMIN)
  /bom-review/:itId     → BomReview (ADMIN)
  /pcb-review           → PcbReview (ADMIN)          # PCB 검토 리스트 → [pcb-review](pcb-review.md)
  /pcb-review/:itId     → PcbReviewDetail (ADMIN)    # PCB 검토 상세
  /pcb-shop-order       → PcbShopOrder (ADMIN)       # PCB 주문내역 (고객 주문, caId=10)
  /pcb-exchange-rate    → ExchangeRateSetting (ADMIN)  # USD 환율 설정 → [pcb-partner-order](pcb-partner-order.md)
  /pcb-rfq-history      → PcbRfqHistory (ADMIN, MASTER_DEALER, PARTNER)   # PCB 견적내역 → [pcb-partner-order](pcb-partner-order.md)
  /pcb-rfq-history/:id  → PcbRfqDetail | PcbRfqDetailMaster(MASTER_DEALER) (ADMIN, MASTER_DEALER, PARTNER)  # 협력사 견적 제출 / MD 하위 선정
  /pcb-purchase-order-history      → PcbPurchaseOrderHistory (ADMIN, MASTER_DEALER, PARTNER)  # PCB 발주 내역
  /pcb-purchase-order-history/:id  → PcbPurchaseOrderDetail (ADMIN, MASTER_DEALER, PARTNER)   # PCB 발주서 상세 (MD 재발주)
  /pcb-shipment-tracking → PcbShipmentTracking (ADMIN, MASTER_DEALER, PARTNER)  # PCB 물류/선적
  /order                → OrderManagement (ADMIN)
  /shop-order           → ShopOrderList (ADMIN)
  /bom-order/:odId/:itId → BomOrder (ADMIN)
  /master-dealer-partners → MasterDealerPartners (ADMIN)   # 마스터딜러 소속 관리
  /purchase-order-history → PurchaseOrderHistory/Partner (ADMIN, MASTER_DEALER, PARTNER)
  /purchase-order-history/:itId → PurchaseOrderDetail | PurchaseOrderDetailMaster(MASTER_DEALER) (ADMIN, MASTER_DEALER, PARTNER)
  /purchase-order-history/:itId/comparison → PurchaseOrderComparison (ADMIN, MASTER_DEALER, PARTNER)
  /shipment-tracking    → ShipmentTracking (ADMIN, MASTER_DEALER, PARTNER)   # 물류/선적 (구 /shipment-proto 목업은 제거됨)
  /rfq-history          → RfqHistory/Partner (ADMIN, MASTER_DEALER, PARTNER)
  /rfq-history/:id      → RfqDetail | RfqDetailMaster(MASTER_DEALER) (ADMIN, MASTER_DEALER, PARTNER)
  /rfq-history/:id/comparison → QuoteComparison (ADMIN, MASTER_DEALER, PARTNER)
/:pathMatch(.*)*        → /로 리다이렉트
```

## Talks To

- **authService** — 전역 `beforeEach` 가드에서 `ensureAuth()` 호출
- **useCurrentUser** — 접근 결정을 위한 `role`과 `loadUser()` 제공
- 모든 뷰 컴포넌트 — 동적 `import()`로 지연 로드

## API Surface

### useCurrentUser 컴포저블
- `user: Ref<UserInfo | null>` — 현재 사용자 정보 (mbId, mbName, mbEmail, memberType, mbLevel, mbNo, role)
- `role: ComputedRef<UserRole>` — 파생된 역할: `ADMIN` | `MASTER_DEALER` | `PARTNER` | `GENERAL`
- `loadUser(): void` — JWT 디코드 후 사용자 상태 채움
- `logout(): void` — 토큰 삭제 후 SamplePCB 로그아웃으로 리다이렉트

### 역할 파생 (`deriveRole`)
- `mbLevel === 10` → `ADMIN`
- `memberType === 'MASTER_DEALER'` → `MASTER_DEALER` (한때 ADMIN 임시 매핑 → 정식 분리)
- `memberType === '파트너'` 또는 `'기업'` → `PARTNER`
- 그 외 → `GENERAL`

### useAppMode 컴포저블
- `mode: Ref<AppMode>` — 현재 앱 모드: `'BOM'` | `'PCB'` (기본 `'BOM'`)
- `setMode(next: AppMode): void` — 모드 전환. 변경 시 `localStorage`(`app_mode` 키)에 자동 저장되어 새로고침 후에도 유지

### 라우트 메타
- `requiredRoles?: UserRole[]` — 해당 라우트에 접근 가능한 역할 목록

## Data

**UserInfo:**
```typescript
interface UserInfo {
  mbId: string | null
  mbName: string | null
  mbEmail: string | null
  memberType: MemberType  // '' | '기업' | '파트너' | '일반' | 'MASTER_DEALER'
  mbLevel: number
  mbNo: number | null     // JWT mb_no — 마스터딜러 물류 두 트랙 역할 판정에 사용
  role: UserRole
}
```

**역할별 기본 라우트:**
- `ADMIN` → `/bom-review`
- `MASTER_DEALER` → `/rfq-history`
- `PARTNER` → `/rfq-history`
- `GENERAL` → `/access-denied`

## Key Decisions

- **기본 거부(deny-by-default) 가드:** `requiredRoles` 메타가 없는 라우트는 접근 허용이 아닌 역할별 기본 라우트로 리다이렉트.
- **클라이언트 측 JWT 디코드:** JWT 페이로드에서 직접 사용자 정보를 추출(`atob` base64 디코드)하여 별도 프로필 API 호출 불필요.
- **싱글톤 사용자 상태:** `useCurrentUser`가 모듈 레벨 `ref`(컴포넌트별 아님)를 사용하여 모든 컴포넌트가 사용자 상태를 공유.
- **역할별 동적 컴포넌트 import:** `/rfq-history`, `/purchase-order-history` 등의 라우트가 역할에 따라 다른 Vue 컴포넌트를 로드하여 각 역할의 화면을 독립적으로 유지. `MASTER_DEALER`는 `rfq-history/:id` → `RfqDetailMaster`, `purchase-order-history/:itId` → `PurchaseOrderDetailMaster`, **`pcb-rfq-history/:id` → `PcbRfqDetailMaster`**(2026-06-15 PCB 견적 2단 중개)로 분기하고, ADMIN 전용 `master-dealer-partners`(소속 관리)·`pcb-exchange-rate`(환율 설정) 라우트가 추가됐다. → [마스터딜러](master-dealer.md)·[pcb-partner-order](pcb-partner-order.md)
- **캐치올 리다이렉트:** 매칭되지 않는 모든 라우트는 `/`로 리다이렉트되고, 이후 역할별 기본 라우트로 재리다이렉트.
- **BOM/PCB 앱 모드는 라우트가 아닌 UI 토글:** `useAppMode`는 라우트 가드와 무관한 별도 싱글톤 상태다. 모드 전환은 네비게이션 메뉴 표시(BOM 검토 ↔ PCB 검토)를 바꾸는 용도이며, `/pcb-review` 라우트 자체는 일반 ADMIN 라우트로 가드된다. → [pcb-review](pcb-review.md)
- **PCB 라우트는 BOM과 같은 역할 구성을 미러:** PCB 견적/발주 내역/물류 라우트는 BOM 대응 라우트와 동일하게 `['ADMIN','MASTER_DEALER','PARTNER']`. 목록(`pcb-rfq-history` 등)은 한 컴포넌트가 내부에서 역할 분기(관리자 그룹 뷰/협력사 플랫)하지만, **상세 `pcb-rfq-history/:id`는 BOM처럼 역할별 동적 컴포넌트 분기**(`MASTER_DEALER`→`PcbRfqDetailMaster`)를 도입했다 — MD 하위 선정 UI가 협력사 제출 화면과 너무 달라서다. TopBar 모드 전환의 비관리자 기본 경로는 `MODE_DEFAULT_PATH_PARTNER`(BOM: `/rfq-history`, PCB: `/pcb-rfq-history`)로 역할 인지형. → [pcb-partner-order](pcb-partner-order.md)

## Gotchas

- `loadUser()`가 모듈 초기화 시(`useCurrentUser.ts` 하단)와 라우터 가드에서 두 번 호출된다 — 타이밍 문제 때문에 의도적.
- JWT 페이로드의 필드명이 표준화되지 않았다 — `pick()`이 여러 키 변형(`mb_id`/`mbId`/`sub`, `mb_name`/`mbName`/`name` 등)을 시도.
- `GENERAL` 사용자는 사실상 차단 — AccessDenied 페이지만 볼 수 있다.
- 기본 경로가 `/smartbom/`이다 (`vite.config.ts`와 라우터의 `createWebHistory` 양쪽에 설정).

## Sources

- `src/router/index.ts`
- `src/composables/useCurrentUser.ts`
- `src/composables/useAppMode.ts`
- `src/types/auth.ts`
- `src/views/AccessDenied.vue`
