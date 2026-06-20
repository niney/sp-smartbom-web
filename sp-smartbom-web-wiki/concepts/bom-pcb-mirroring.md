---
concept: BOM→PCB 미러링 (도메인 복제 패턴)
last_compiled: 2026-06-20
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
- **2026-06-11 마스터딜러 두 트랙(발주)** in [master-dealer](../topics/master-dealer.md): `parent_mb_no` 0 센티넬·UK 패턴·격리 쿼리(관리자=0/협력사=본인/MD=OR)를 PCB 발주서에 복제. 처음엔 견적 단계 마진 박제를 미뤘으나(아래) 미러링이 층 단위로 진행됨을 보여준 출발점.
- **2026-06-15 견적 2단 중개까지 미러** in [pcb-partner-order](../topics/pcb-partner-order.md)·[master-dealer](../topics/master-dealer.md): 미뤘던 하위 재견적+마진 박제를 `sp_pcb_partner_order`에 `parent_mb_no`/`selected_sub`/`margin_rate`로 추가하고 MD 화면(`PcbRfqDetailMaster`)을 BOM `RfqDetailMaster`의 단순형으로 클론. **PCB는 flat 1행이라 부품별 PEI 루프를 버린 채로 미러** — 단순화가 "층 생략"이 아니라 "층 안의 반복 생략"으로도 나타남.
- **2026-06-15 EQ 진행 머신 — status 재사용** in [pcb-partner-order](../topics/pcb-partner-order.md): 발주서 `status`를 `발주접수→EQ승인요청→EQ완료→생산시작→생산완료` 진행 머신으로 재사용(별도 컬럼·테이블 없음). 선적(`sp_shipment.order_type`)과 같은 "상태 없는 진행 머신 공용" 결정의 변형 — 여기선 공용 컬럼 대신 **기존 컬럼 재해석**. 상태→액션 매핑은 프론트 `pcbEqWorkflow.ts`가 단일 진실.
- **2026-06-18 USD 다중통화** in [pcb-partner-order](../topics/pcb-partner-order.md): BOM은 KRW 단일이지만 PCB는 해외 협력사가 있어 통화 분기 도입. 기존 `price`/`order_price`(KRW)는 그대로 두고 원본·환율 컬럼을 옆에 더하는 **비파괴 증분** 방식 — 미러링이 "BOM에 없는 축"도 BOM 코드를 안 깨고 얹을 수 있음을 보여줌. → [USD 다중통화 박제](usd-currency-stamping.md)
- **2026-06-08~11 견적 단계** in [pcb-partner-order](../topics/pcb-partner-order.md)·[rfq](../topics/rfq.md): BOM RFQ의 역할별 화면 분기(관리자 그룹 뷰/협력사 플랫)·본인 강제 격리·한글 status 리터럴을 PCB RFQ가 미러. PartnerQuoteModal은 `preselectedMbNos`/`includeMasterDealers`/`showCurrency` prop 추가로 공유.
- **2026-06-11 주문 목록 분리** in [purchase-orders](../topics/purchase-orders.md): g5ShopOrders 검색의 `caId` 기본값(41)을 백엔드에서 제거하고 BOM(41)/PCB(10)를 프론트가 명시 — 공용 API를 분기 없이 양쪽이 쓰는 방식.
- **2026-06-20 물류 단위 승격 — PCB가 BOM을 앞지름** in [shipment](../topics/shipment.md)·[pcb-partner-order](../topics/pcb-partner-order.md): PCB 물류 단위를 발주서 1건에서 **선적 그룹**(여러 견적건=발주서 묶음)으로 올렸다(`PcbShipmentDocBoard`→`PcbShipmentGroupBoard`). 진행 머신·`ShipmentPanel`은 그대로 공용이지만 **BOM은 여전히 per-doc** — 지금까지의 미러링은 "PCB가 BOM을 따라가며 단순화"였는데 여기선 **PCB가 BOM에 없는 상위 계층(그룹·배정)을 먼저 깔았다**(방향이 역전). 신규 `sp_shipment_group` + `doc.shipment_group_id`/`shipment_id`, `sp_shipment.partner_order_document_id` NULL 완화. 거기에 BOM에 없는 **상업송장 자동 생성기**(`InvoiceEditorModal`, POI 엑셀 + html2canvas PDF)까지 PCB 전용으로 얹음.

## What This Means

- **"공용이냐 분리냐"의 기준은 상태의 성격이다.** 도메인 식별자(견적서/발주서)가 다르면 분리하고, 진행 기록처럼 자기 PK로 닫혀 있으면 공용+구분 컬럼이 싸다. 새 도메인(예: 케이블, 스텐실)을 추가할 때도 같은 기준을 적용하면 된다.
- **공용 테이블에 구분 컬럼을 넣는 순간, 기존 코드 전수 수정이 따라온다.** `sp_shipment.order_type` 도입 시 docId 기반 조회 4곳을 모두 `orderType` 필터로 바꿔야 했다 — 한 곳이라도 빠지면 BOM/PCB 데이터가 교차 오염된다. 구분 컬럼 추가는 "추가"가 아니라 "전수 마이그레이션"으로 취급할 것.
- **클론 화면은 디버깅 비용을 낮추는 대신 동기화 비용을 만든다.** BOM 쪽 버그 수정·UX 개선이 PCB 클론에 자동 전파되지 않는다(페이징 컨벤션이 벌써 갈라져 있다 — 0-base vs 1-base). 공유 컴포넌트로 흡수된 부분(ShipmentPanel)만 양쪽이 같이 좋아진다.
- **미러링은 전체 복제도, 영구 생략도 아니다 — 점증한다.** PCB는 BOM의 계층 중 **항목(POI)/배정**은 거래 단위가 "문서 1건"이라 영구히 버렸지만, **마진 박제(견적 2단 중개)는 처음 미뤘다가 나중에 채웠다**(발주→물류→견적 순). "거래 단위가 무엇인가"(항목 vs 문서)는 *영구히* 버릴 층을, "지금 필요한가"는 *당장* 미룰 층을 가른다 — 둘을 구분하지 않으면 "안 만든 것"과 "아직 안 만든 것"이 뭉뚱그려져 옛 결정문이 금세 거짓이 된다(이 위키도 그래서 정정함).
- **미러링은 단방향이 아니다 — PCB가 BOM을 앞지를 수 있다.** 선적 그룹·인보이스 생성기는 BOM에 없는 계층을 PCB가 먼저 깐 사례다(해외 협력사·통관이라는 PCB 고유 요구가 동인). "PCB=BOM의 부분집합"이라는 가정으로 코드를 짜면 이런 역방향 확장을 놓친다. 한쪽이 먼저 판 계층은 나중에 반대쪽으로 역미러될 수 있으므로(BOM도 그룹 물류로 갈 여지), 공용 가능한 부분(`sp_shipment_group.order_type`, `ShipmentPanel`)은 처음부터 양쪽을 염두에 두고 설계됐다.

## Sources

- [pcb-partner-order](../topics/pcb-partner-order.md)
- [pcb-review](../topics/pcb-review.md)
- [shipment](../topics/shipment.md)
- [purchase-orders](../topics/purchase-orders.md)
- [rfq](../topics/rfq.md)
- [master-dealer](../topics/master-dealer.md)
