# Compile Log

## 2026-04-14 — Initial compilation

- **Source files scanned:** 51 (35 .vue, 16 .ts)
- **Topics created:** 8
- **Concepts discovered:** 3
- **Knowledge files found:** 1 (README.md — generic template)
- **Duration:** First compile

## 2026-06-05 — 물류/선적 도메인 추가

- **Topics updated:** shipment(신규), services-api, routing-auth
- **New topics:** shipment
- **Concepts updated:** role-based-access (역할 교대 진행 섹션 추가)
- **Schema:** schema.md 신규 생성 (기존 8토픽/3개념 + shipment)
- **Sources changed:** 7 (ShipmentTracking.vue, Shipment.types.ts, ShipmentTracking.types.ts, ShipmentDocBoard.vue, ShipmentPanel.vue, shipmentService.ts, uploadService.ts)
- **Notes:** 발주서당 N선적·항목 단위 배정·6단계 역할 교대(ADMIN↔PARTNER) 진행. 구 ShipmentProto* 목업 → Shipment* 실페이지로 통일, /shipment-proto 라우트 제거.

## 2026-06-07 — 마스터딜러 2단 중개 도메인 추가

- **Topics updated:** master-dealer(신규), rfq, purchase-orders, shipment, routing-auth
- **New topics:** master-dealer
- **New concepts:** master-dealer-intermediation
- **Concepts updated:** role-based-access(4역할+forcedRole), price-hierarchy(마진 박제)
- **Schema:** master-dealer 토픽 + master-dealer-intermediation 개념 등록, Evolution Log 갱신
- **Sources scanned:** doc/master-dealer*.md 5개 + 관련 프론트/백엔드 파일
- **Sources changed:** doc/master-dealer.md, -data.md, -estimate.md, -order.md, -shipment.md, flow-visual.html(3자 레인), RfqDetailMaster.vue, PurchaseOrderDetailMaster.vue, MasterDealerPartners.vue, ShipmentListRowItem.vue, ShipmentTracking.vue/.types.ts, PartnerQuoteModal.vue, auth.ts, useCurrentUser.ts, router/index.ts, SideNav.vue + 백엔드(samplepcb_xpse) 마스터딜러 엔티티/서비스/리소스/리포
- **Notes:** 관리자 ↔ 마스터딜러 ↔ 하위 협력사 2단 중개. parent_mb_no(0=관리자직접 센티넬) 계층, selected_sub/margin_rate 마진 박제, 물류 두 트랙(mb_no=나 OR parent=나)·발주서별 forcedRole 자동 전환, 물류 좌측 주문건 그룹화(입고→출고 소프트 게이팅). doc/master-dealer*.md 전수 반영. 미구현: 관리자→마스터딜러 견적요청 진입(PartnerQuoteModal 후보).
