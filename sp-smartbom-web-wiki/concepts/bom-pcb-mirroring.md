---
concept: BOM→PCB 미러링 (도메인 복제 패턴)
last_compiled: 2026-06-11
topics_connected: [pcb-partner-order, pcb-review, shipment, purchase-orders, rfq, master-dealer]
status: active
---

# BOM→PCB 미러링 (도메인 복제 패턴)

## Pattern

PCB 도메인은 BOM에서 검증된 흐름(RFQ → 선정 → 발주 → 물류)을 **데이터는 분리하고, 진행 머신은 공용으로** 미러링한다. 매 단계에서 같은 3택 결정이 반복된다: ① BOM 테이블/화면을 재사용할까, ② 분기(if PCB)를 넣을까, ③ 별도로 신설할까 — 이 프로젝트의 일관된 답은:

- **도메인 데이터(견적·발주)는 별도 테이블 신설** — `sp_pcb_partner_order`, `sp_pcb_partner_order_document`. BOM 테이블은 견적서(sp_estimate_document) FK가 축이라 PCB(it_id 축)를 끼우면 모든 쿼리가 오염된다.
- **상태 없는 진행 머신은 공용 + 구분 컬럼** — `sp_shipment.order_type`('BOM'/'PCB'), 진행 저장/삭제 API와 `ShipmentPanel.vue`는 무수정 재사용. shipmentId가 전역 유일이라 가능.
- **화면은 클론** — `ShopOrderList→PcbShopOrder`, `RfqHistory→PcbRfqHistory`, `ShipmentTracking→PcbShipmentTracking`, `PurchaseOrderHistory→PcbPurchaseOrderHistory`. 공유 컴포넌트(PartnerQuoteModal, ShipmentPanel, ShipmentListRowItem, SelectBox)는 prop 확장으로만 재사용.
- **PCB 고유 단순화** — 거래가 견적 1건이므로 항목(POI)·배정·비교 패널 계층을 통째로 생략.

## Instances

- **2026-06-11 발주~물류** in [pcb-partner-order](../topics/pcb-partner-order.md)·[shipment](../topics/shipment.md): PCB 발주서 테이블 신설 + sp_shipment에 `order_type` 추가. 진행 패널·진행 API 무수정 공용, 보드만 PCB 전용(`PcbShipmentDocBoard` — 항목 배정 없음, ship_qty는 선적 행에 직접).
- **2026-06-11 마스터딜러 두 트랙** in [master-dealer](../topics/master-dealer.md): `parent_mb_no` 0 센티넬·UK 패턴·격리 쿼리(관리자=0/협력사=본인/MD=OR)를 PCB 발주서에 그대로 복제. 단 견적 단계의 하위 재견적+마진 박제는 복제하지 않음(MD가 직접 견적가 입력) — 미러링은 전부가 아니라 필요한 층만.
- **2026-06-08~11 견적 단계** in [pcb-partner-order](../topics/pcb-partner-order.md)·[rfq](../topics/rfq.md): BOM RFQ의 역할별 화면 분기(관리자 그룹 뷰/협력사 플랫)·본인 강제 격리·한글 status 리터럴을 PCB RFQ가 미러. PartnerQuoteModal은 `preselectedMbNos` prop 추가로 공유.
- **2026-06-11 주문 목록 분리** in [purchase-orders](../topics/purchase-orders.md): g5ShopOrders 검색의 `caId` 기본값(41)을 백엔드에서 제거하고 BOM(41)/PCB(10)를 프론트가 명시 — 공용 API를 분기 없이 양쪽이 쓰는 방식.

## What This Means

- **"공용이냐 분리냐"의 기준은 상태의 성격이다.** 도메인 식별자(견적서/발주서)가 다르면 분리하고, 진행 기록처럼 자기 PK로 닫혀 있으면 공용+구분 컬럼이 싸다. 새 도메인(예: 케이블, 스텐실)을 추가할 때도 같은 기준을 적용하면 된다.
- **공용 테이블에 구분 컬럼을 넣는 순간, 기존 코드 전수 수정이 따라온다.** `sp_shipment.order_type` 도입 시 docId 기반 조회 4곳을 모두 `orderType` 필터로 바꿔야 했다 — 한 곳이라도 빠지면 BOM/PCB 데이터가 교차 오염된다. 구분 컬럼 추가는 "추가"가 아니라 "전수 마이그레이션"으로 취급할 것.
- **클론 화면은 디버깅 비용을 낮추는 대신 동기화 비용을 만든다.** BOM 쪽 버그 수정·UX 개선이 PCB 클론에 자동 전파되지 않는다(페이징 컨벤션이 벌써 갈라져 있다 — 0-base vs 1-base). 공유 컴포넌트로 흡수된 부분(ShipmentPanel)만 양쪽이 같이 좋아진다.
- **미러링은 전체 복제가 아니다.** PCB는 BOM의 6개 계층 중 항목/배정/마진박제를 의도적으로 버렸다. "거래 단위가 무엇인가"(항목 vs 문서)가 어떤 계층을 버릴 수 있는지를 결정한다.

## Sources

- [pcb-partner-order](../topics/pcb-partner-order.md)
- [pcb-review](../topics/pcb-review.md)
- [shipment](../topics/shipment.md)
- [purchase-orders](../topics/purchase-orders.md)
- [rfq](../topics/rfq.md)
- [master-dealer](../topics/master-dealer.md)
