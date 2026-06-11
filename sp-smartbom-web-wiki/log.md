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

## 2026-06-11 — 세트수량 박제 전환 + PCB 검토 모드

- **Topics updated:** pcb-review(신규), bom, rfq, services-api, routing-auth, ui-foundation, master-dealer
- **New topics:** pcb-review
- **New concepts:** set-quantity-stamping
- **Concepts updated:** price-hierarchy (세트수량 섹션을 박제 모델로 교체)
- **Schema:** pcb-review 토픽 + set-quantity-stamping 개념 등록, Evolution Log 갱신
- **Sources changed:** 약 25개 — doc/bom-review*.md, doc/rfq-*.md, doc/quote-comparison.md, BomDetailTable.vue, BomOrderPanel.vue, BomReview.vue, priceService.ts, rfqQty.ts(신규), RfqItemTable.vue, RfqDetail.vue, QuoteComparisonPanel.vue, QuoteItemCardList.vue, RfqHistory.types.ts, RfqDetailMaster.vue, PcbReview.vue(신규), PcbReviewDetail.vue(신규), PcbEstimatePrintModal.vue(신규), pcbCart.ts(신규), useAppMode.ts(신규), SideNav.vue, TopBar.vue, router/index.ts
- **Notes:** (1) 세트수량 박제 전환(9d7bb87) — applySetQuantities가 행 수량을 max(BOM수량×(세트+예비), MOQ)로 재설정, getSetAware* 파생 계산 제거, 소계는 단순 단가×수량. 견적 비교 탭 반영은 적용(e278168) 후 롤백(c7888f8). RFQ 상세 반영(55b84fb)은 유지. (2) PCB 검토 모드 신설 — BOM/PCB 모드 토글, /pcb-review 리스트·상세, 견적서 인쇄 모달. (3) 관리자의 마스터딜러 하위 진행 readonly 가시화(77bcb73). (4) /quote 라우트 폐기(148de73)는 해당 커밋에서 위키 동시 갱신됨.
