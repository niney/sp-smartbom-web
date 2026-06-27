# 발주 관리

## Purpose

발주 모듈은 견적/RFQ 과정이 완료된 후 확정된 주문을 추적한다. 협력사 이행 상태가 포함된 발주 내역을 보여주고, 협력사 간 가격 비교를 가능하게 하며, 개별 주문의 상세 화면을 제공한다. ADMIN과 PARTNER 역할 모두 각자에 맞는 화면으로 이 모듈에 접근한다.

## Architecture

**주요 파일:**
- `src/views/PurchaseOrderHistory.vue` — 관리자 화면: 협력사 발주 요약이 포함된 견적 목록 (라우트: `/purchase-order-history`)
- `src/views/PurchaseOrderHistoryPartner.vue` — 협력사 화면: 같은 라우트, 역할에 따라 전환
- `src/views/PurchaseOrderDetail.vue` — 특정 `itId`의 모든 협력사 발주 상세 (라우트: `/purchase-order-history/:itId`)
- `src/views/PurchaseOrderComparison.vue` — 협력사별 발주 항목 비교 (라우트: `/purchase-order-history/:itId/comparison`)

**역할 기반 라우팅:** RFQ와 동일하게 `useCurrentUser().role` 기반으로 관리자/협력사 버전을 동적 import한다.

## Talks To

- **검색 서버 API:**
  - `GET /api/spPartnerOrders/_searchWithPartnerOrders` — 협력사 발주 포함 견적 목록 (관리자)
  - `GET /api/spPartnerOrders/byItId/{itId}` — 특정 견적의 모든 협력사 발주 조회

## API Surface

**PurchaseOrderHistory (관리자):**
- 검색 및 상태 필터가 있는 페이지네이션 목록
- 견적별 협력사 발주를 펼치는 확장 그룹
- 상태 옵션: 주문, 입금, 준비, 배송, 완료, 취소

**PurchaseOrderDetail:**
- 특정 `itId`의 모든 `PartnerOrderDetail` 표시
- 항목별 이행 상태: 상태, 가격, 납기일, 메모

**PurchaseOrderComparison:**
- `PartRow` 구조로 데이터 피벗: 부품별 한 행, 협력사별 열
- 협력사 간 가격/상태 비교 가능

## Data

**주요 타입:**
- `EstimateWithOrders` — `PartnerOrder[]` 배열이 포함된 견적 요약
- `PartnerOrderDetail` — `OrderItem[]` 항목이 포함된 전체 협력사 발주
- `OrderItem` — 부품별 발주 데이터 (가격, 상태, 메모, 납기일)
- `PartRow` — 피벗 뷰 타입: `estimateItemId` → `Map<partnerId, OrderItem>`

## Key Decisions

- **RFQ와 동일한 역할 전환 패턴:** 관리자와 협력사 화면을 라우터 레벨에서 깔끔하게 분리.
- **확장 그룹 패턴:** 주문이 견적별로 그룹화되어 기본적으로 펼쳐진 상태이며, `Set<number>`로 접힘 상태를 관리.
- **비교 화면 피벗 테이블:** 협력사별 데이터를 부품별 행 + 협력사 열로 변환하여 직관적인 가격 비교 제공.
- **마스터딜러 발주 계층:** `MASTER_DEALER`는 `purchase-order-history/:itId` → `PurchaseOrderDetailMaster`로 분기한다. 발주 준비 API(`/masterDealer/orderPrep/{itId}`)가 견적 선정 하위(`selected_sub`)+견적가를 발주 기본값으로 끌어오고(수정 가능), 하위 협력사에 재발주 시 POD `parent_mb_no=마스터딜러`로 기록된다. POD도 견적과 동일한 `parent_mb_no` UK 패턴. → [마스터딜러](master-dealer.md)·[마스터딜러 중개 구조](../concepts/master-dealer-intermediation.md)
- **주문 목록 caId는 프론트 명시 (2026-06-11):** `g5ShopOrders/_search`의 `caId` 기본값(41)을 백엔드에서 제거 — BOM 발주 목록(`ShopOrderList`)이 `caId=41`, PCB 발주 목록(`PcbShopOrder`)이 `caId=10`을 각각 명시 전달한다. PCB 발주 내역(`/pcb-purchase-order-history`)은 본 모듈이 아니라 별도 모듈 → [PCB 협력사 흐름](pcb-partner-order.md)
- **외부 공급사 API 자동 발주 (2026-06-27):** 협력사가 Mouser(6253) 등이면 발주서(POD) 생성 후 미리보기→실주문으로 **API 자동 발주**한다(부분배송·다공급사 추상화). 발주상세에 외부 주문번호 노출. → [외부 공급사 발주](external-supplier-order.md)·[외부 공급사 발주 추상화](../concepts/external-supplier-ordering.md)

## Gotchas

- 비교 화면 타입(`PartRow`)이 공유 타입 파일이 아닌 컴포넌트 내부에 정의되어 있다.
- `PurchaseOrderDetail`과 `PurchaseOrderComparison`이 같은 `PartnerOrderDetail` / `OrderItem` 인터페이스를 각각 독립적으로 정의한다.
- **마스터딜러 격리:** 발주 목록(`findEstimateListWithPartnerOrders`)에서 관리자는 `parent_mb_no=0`만, 마스터딜러는 `mb_no=나 OR parent_mb_no=나`(두 트랙). `_searchWithPartnerOrders`에 `masterDealerMbNo` 스코프 추가됨(물류와 공유).

## Sources

- `src/views/PurchaseOrderHistory.vue`
- `src/views/PurchaseOrderHistoryPartner.vue`
- `src/views/PurchaseOrderDetail.vue`
- `src/views/PurchaseOrderDetailMaster.vue`
- `src/views/PurchaseOrderComparison.vue`
