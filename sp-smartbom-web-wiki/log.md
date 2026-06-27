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

## 2026-06-11 (2차) — PCB 협력사 흐름 (견적요청→선정→발주→물류)

- **Topics updated:** pcb-partner-order(신규), pcb-review, shipment, master-dealer, routing-auth, rfq, purchase-orders, services-api, ui-foundation
- **New topics:** pcb-partner-order
- **New concepts:** bom-pcb-mirroring
- **Concepts updated:** master-dealer-intermediation(PCB 단순형 인스턴스), role-based-access(PCB 접근 범위·forcedRole 미러)
- **Schema:** pcb-partner-order 토픽 + bom-pcb-mirroring 개념 등록, Evolution Log 갱신
- **Sources scanned:** 커밋 738aa4d~57e01f8 (8커밋), 프론트 19개 + 백엔드(samplepcb_xpse)·레거시 PHP
- **Sources changed:** PcbRfqHistory.vue(신규), PcbRfqDetail.vue(신규), PcbShopOrder.vue(신규), PcbPurchaseOrderHistory.vue(신규), PcbPurchaseOrderDetail.vue(신규), PcbShipmentTracking.vue(신규), PcbOrderModal.vue(신규), PcbShipmentDocBoard.vue(신규), pcbPartnerOrderDoc.ts(신규), PcbReviewDetail.vue, PcbReview.vue, PartnerQuoteModal.vue, SideNav.vue, TopBar.vue, router/index.ts, shipmentService.ts, Shipment.types.ts, pcbCart.ts, ShopOrderList.vue + 백엔드 SpPcbPartnerOrder*/SpPcbPartnerOrderDocument*/SpShipment(order_type) + PHP sendPcbEstimateMail
- **Notes:** (1) PCB 협력사 견적요청(738aa4d) — 신규 `sp_pcb_partner_order`(MyISAM), diff 배정, 레거시 PHP 메일 발송. (2) PCB RFQ 내역/상세(9b546fa·a71524c) — 관리자 그룹 뷰/협력사 플랫, 견적가 제출. (3) 선정/취소 + it_24(d24865b) — 판매가 전파 + meta_item 스냅샷 원복. (4) PCB 발주 목록(1e35634) — caId 기본값 백엔드 제거, BOM 41/PCB 10 프론트 명시. (5) 발주~물류(57e01f8) — `sp_pcb_partner_order_document`(parent_mb_no 2단 중개, POI 없음), `sp_shipment.order_type` 공용화(진행 API·ShipmentPanel 무수정 재사용), MD 수주/재발주 두 트랙 + myPartnerSummaries. DDL 2건 수동 적용 필요(create_sp_pcb_partner_order_document.sql, alter_sp_shipment_order_type.sql).

## 2026-06-19 — PCB USD 다중통화 + EQ 워크플로 + MD 견적 2단 중개

- **Topics updated:** pcb-partner-order(대폭), master-dealer, pcb-review, routing-auth, services-api, ui-foundation
- **New topics:** 없음
- **New concepts:** usd-currency-stamping
- **Concepts updated:** master-dealer-intermediation(PCB 견적 복제·EQ 다리), bom-pcb-mirroring(견적 점증·EQ status 재사용·USD 비파괴 증분), price-hierarchy(USD 환율 박제), role-based-access(EQ 역할 교대·ADMIN 기본라우트 /quote→/bom-review 정정)
- **Schema:** usd-currency-stamping 개념 등록, master-dealer/pcb-partner-order/bom-pcb-mirroring 설명 갱신, Evolution Log 추가
- **Sources scanned:** ~86 (81 + 신규 5: ExchangeRateSetting.vue, PcbRfqDetailMaster.vue, PcbEqPanel.vue, pcbEqWorkflow.ts, doc/master-dealer-pcb-estimate.md)
- **Sources changed:** 22 (커밋 3093919~22ab111 중 USD/EQ/MD견적 관련, e32dffc 이후). 프론트 18 + doc 3 + main.ts. 백엔드(samplepcb_xpse) ExchangeRateService/KoreaEximExchangeRateService/ConfigExchangeRateService·G5Member(@DynamicUpdate)·SpPcbPartnerOrder*(parent/selected_sub/margin·통화)·SpPcbPartnerOrderDocument*(EQ 전이·미러·prep). 메모리 project_pcb_usd_currency.md 1차 소스.
- **옛 결정 정정 2건:** (1) "PCB 견적단계 MD는 일반 협력사·하위 재견적 없음"(커밋 2252b5d~5a4b757 PcbRfqDetailMaster로 정식화) → 견적 2단 중개. (2) "관리자→마스터딜러 견적요청 진입 미구현"(includeMasterDealers prop으로 해결, PCB 적용·BOM opt-in 대기).
- **Notes:** (1) USD 다중통화(568f15b·22ab111) — 통화=`g5_member.mb_currency` 멤버속성, 원본 보존(`price`/`order_price`는 KRW 유지)+선정/발주 시 환율 박제(원본/환율 옆컬럼), `ExchangeRateService`(KoreaEximExchangeRateService @Primary → Config fallback), `/api/exchangeRate/usd`, 환율 설정 화면. MD-하위 통화 일치 모델. (2) EQ 워크플로(7634fa0~5a4b757) — 발주서 status 5단계 진행 머신(발주접수→EQ승인요청→EQ완료→생산시작→생산완료), RECEIVER/ORDERER 역할 교대·revert·내차례 배지·MD fallback, `PcbEqPanel`/`pcbEqWorkflow.ts`. (3) MD PCB 견적 2단 중개 + 발주목록 견적건 1행 병합(`_searchGrouped`). DDL 수동 적용(alter_sp_pcb_partner_order_masterdealer.sql, alter_pcb_usd_support.sql, MyISAM이라 ADD COLUMN만), 통화 토글 G5Member @DynamicUpdate는 코드만(DDL 불필요).

## 2026-06-20 — PCB 선적 그룹 + 상업송장 생성기

- **Topics updated:** shipment(대폭 — PCB 트랙 재작성 + 인보이스 섹션), pcb-partner-order, services-api, ui-foundation
- **New topics:** 없음 (선적 그룹·인보이스 모두 `shipment` 토픽에 흡수)
- **New concepts:** 없음
- **Concepts updated:** bom-pcb-mirroring(물류 단위 승격·PCB가 BOM 앞지름·역방향 미러), master-dealer-intermediation(선적 그룹 leg=두-트랙 축)
- **Schema:** shipment 토픽 설명 갱신, bom-pcb-mirroring/master-dealer-intermediation 개념 설명 갱신, Evolution Log 추가
- **Sources scanned:** ~89 (86 + 신규 4: doc/shipment-group.md, doc/invoice-generator.md, PcbShipmentGroupBoard.vue, InvoiceEditorModal.vue / 삭제 1: PcbShipmentDocBoard.vue)
- **Sources changed:** 13 (커밋 ded8471·59c7677·abf07dd). 프론트: shipmentService.ts(+232), PcbShipmentGroupBoard.vue(신규), InvoiceEditorModal.vue(신규), ShipmentPanel.vue(enableInvoiceGen prop), PcbShipmentTracking.vue(재작성), pcbPartnerOrderDoc.ts(+shipmentGroupId/shipmentId), style.css(+33), package.json(jspdf/html2canvas-pro), PcbShipmentDocBoard.vue(삭제). doc: shipment-group.md(신규), invoice-generator.md(신규), master-dealer-shipment.md(PCB 그룹 안내). 백엔드(samplepcb_xpse): SpShipmentGroup*/SpShipmentGroupService·Resource, SpInvoiceDTO/SpShipmentInvoiceService·Resource/SpInvoiceXlsxRenderer, SpShipment(+shipment_group_id·invoice_data·partner_order_document_id NULL 완화), SpPcbPartnerOrderDocument(+shipment_group_id/shipment_id), per-doc 선적 엔드포인트·서비스 제거. 메모리 project_pcb_shipment_group.md·project_pcb_invoice_generator.md 1차 소스.
- **Notes:** (1) **선적 그룹** — PCB 물류 단위를 발주서 1건에서 "선적 그룹"(같은 sender→receiver leg의 발주서 묶음)으로 승격. 그룹=(orderType, sender_mb_no, receiver_mb_no), 멤버십=`doc.shipment_group_id`, 배정=`doc.shipment_id`, 그룹 선적은 `partner_order_document_id` NULL. 격리는 발주와 동형(관리자=receiver0/협력사=sender/MD=양트랙). 구조 작업(생성/배정/삭제)은 보내는측만, 진행 6단계·`ShipmentPanel` 무수정 공용. `PcbShipmentDocBoard`(per-doc)→`PcbShipmentGroupBoard`, PCB per-doc 선적 API/함수 제거, cascade는 `detachDocs`. 입고→출고 게이팅은 그룹이 견적건 가로질러 itId 기준 모호 → 소프트 미적용. (2) **상업송장 생성기** — 그룹 선적 1건당 1장, 그 선적 배정 견적건으로 자동 채움 + HS CODE/중량/발송인 주소 편집. 엑셀=백엔드 POI(`SpInvoiceXlsxRenderer`, xlsx는 Excel이 CJK 렌더), PDF=미리보기 DOM `html2canvas-pro`+`jspdf` 캡처(oklch 회피 위해 인라인 hex 스타일), 둘 다 `invoiceFile` 슬롯 첨부. 저장본 우선(`getDraft`가 `invoice_data` 있으면 그대로). `InvoiceEditorModal`은 `defineAsyncComponent`+`v-if` 지연 로딩(jspdf/html2canvas 코드 스플릿). DDL 5건 수동 적용(create_sp_shipment_group.sql, alter_sp_pcb_partner_order_document_shipment_group.sql, alter_sp_shipment_shipment_group.sql, alter_sp_shipment_invoice_data.sql, + partner_order_document_id NULL 완화)·백엔드 재시작·`npm i --legacy-peer-deps` 필요. 정본 doc shipment-group.md·invoice-generator.md.

## 2026-06-27 — 외부 공급사 발주(Mouser) 추가

- **변경 소스:** doc/bom-order-mouser.md·bom-order-mouser-handoff.md(신규), doc/README.md, src/ Mouser 4파일(purchaseOrderService.ts·MouserPreviewModal.vue·BomOrder.vue·PurchaseOrderDetail.vue) + 백엔드 samplepcb_xpse(별도 레포)
- **신규 토픽:** external-supplier-order
- **신규 개념:** external-supplier-ordering
- **갱신 토픽:** purchase-orders (외부공급사 발주 교차참조)
- **요지:** Mouser Order API 연동(Cart/Order·미리보기→실주문), 다공급사 추상화(ExternalSupplierOrderService+mb_no 라우팅), SKU 박제, 부분배송(OrderType=Rush). 미리보기·부분배송 실검증 완료, 실주문 테스트 미완. 커밋 754ec30·717a0da.
