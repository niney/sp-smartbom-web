# sp-smartbom-web 위키

> 전자부품 BOM 분석, 가격 산정, 협력사 견적요청(RFQ), 발주 이행을 관리하는 Vue 3 + TypeScript + Vite 애플리케이션.

## 토픽

| 토픽 | 설명 |
|------|------|
| [BOM (Bill of Materials)](topics/bom.md) | 핵심 모듈: BOM 검토, 부품 매칭, 가격 산정, 마진 관리 |
| [RFQ (견적요청)](topics/rfq.md) | 협력사 견적요청, 회신, 비교 |
| [견적서](topics/estimate.md) | 고객용 견적서 생성 및 이메일 발송 |
| [발주 관리](topics/purchase-orders.md) | 발주 추적, 협력사 이행, 가격 비교 |
| [물류/선적](topics/shipment.md) | 선적 6단계 진행, AWB/Invoice 첨부, 마스터딜러 두 트랙(입고→출고). BOM=발주서 단위 N선적·항목 배정 / PCB=선적 그룹 단위(여러 견적건 묶음) + 그룹 선적당 상업송장 자동 생성기 (별칭: 선적, shipment, 물류, 배송, AWB, 선적 그룹, shipment group, sp_shipment_group, PcbShipmentGroupBoard, 인보이스, 상업송장, invoice, InvoiceEditorModal, commercial invoice) |
| [마스터딜러](topics/master-dealer.md) | 관리자 ↔ 마스터딜러 ↔ 하위 협력사 2단 중개(견적/발주/물류/EQ), parent_mb_no 계층, 마진 박제. PCB도 전 영역 2단 중개 (별칭: master dealer, MASTER_DEALER, 2단 중개, 3자 중개, 소속, 하위 협력사, PcbRfqDetailMaster, master-dealer-pcb-estimate) |
| [견적관리](topics/quote-management.md) | 관리자 랜딩 페이지 및 견적 목록 |
| [서비스 & API](topics/services-api.md) | 인증, fetch 래퍼, 쿠키, 가격 계산 엔진 |
| [라우팅 & 인증](topics/routing-auth.md) | 라우트 구조, 역할 기반 접근, 사용자 신원 |
| [UI 기반](topics/ui-foundation.md) | 레이아웃, 공유 컴포넌트, 컴포저블, 스타일링 |
| [PCB 검토](topics/pcb-review.md) | PCB 제작 견적(장바구니) 조회·검토·견적서 인쇄, BOM/PCB 앱 모드 토글, 협력사 흐름 진입점 (별칭: pcb-review, PCB 모드, useAppMode, g5ShopCarts, SPEC_ROWS, PcbEstimatePrintModal, PCB 발주 목록, PcbShopOrder, it_24) |
| [PCB 협력사 흐름](topics/pcb-partner-order.md) | PCB 협력사 견적요청→견적 제출→선정→발주→EQ 승인/생산→물류 전 생명주기 + MD 견적 2단 중개 + USD 다중통화 (별칭: PCB RFQ, PCB 견적내역, PCB 주문내역, pcb-rfq-history, sp_pcb_partner_order, sp_pcb_partner_order_document, PCB 발주 내역, PcbOrderModal, PcbEqPanel, pcbEqWorkflow, EQ 승인, 환율 설정, ExchangeRateSetting, USD, sendPcbEstimateMail, 협력사 견적요청, 선정, 발주, 내 차례) |
| [외부 공급사 발주](topics/external-supplier-order.md) | Mouser 등 외부 공급사에 API 자동 발주(검색→발주서→미리보기→실주문), 다공급사 추상화·부분배송·SKU 박제 (별칭: Mouser, 외부공급사, external supplier, ExternalSupplierOrderService, MouserOrderSubService, Cart API, Order API, 부분배송, backorder, OrderType, Rush, 6253) |

## 개념

| 개념 | 설명 |
|------|------|
| [가격 계층](concepts/price-hierarchy.md) | 가격 흐름: 오버라이드 > 개별 마진 > 전체 마진 > 원가 (+ 마스터딜러 마진 박제 + USD 환율 박제) |
| [역할 기반 접근](concepts/role-based-access.md) | 4역할 시스템 (ADMIN, MASTER_DEALER, PARTNER, GENERAL), 라우트 게이팅 + 역할 교대/forcedRole + PCB EQ(RECEIVER/ORDERER·MD fallback) |
| [마스터딜러 중개 구조](concepts/master-dealer-intermediation.md) | parent_mb_no 2단 중개 패턴 (견적·발주·물류·EQ 동형), 0 센티넬, 마진 박제, 층 단위 점증 적용 |
| [SSO 인증](concepts/sso-auth.md) | SamplePCB PHP 백엔드와의 쿠키 기반 SSO |
| [세트수량 박제](concepts/set-quantity-stamping.md) | 세트수량은 파생 계산이 아닌 수량 박제(수량이 단일 진실), sp_estimate_item.qty 의미가 저장 주체마다 다른 함정 (별칭: 세트수량, setQuantity, applySetQuantities, 수량 박제) |
| [BOM→PCB 미러링](concepts/bom-pcb-mirroring.md) | 도메인 복제 패턴: 데이터는 별도 테이블, 진행 머신은 공용+구분 컬럼(order_type)/기존 컬럼 재해석(EQ status), 화면은 클론, 층 단위 점증 (별칭: 미러링, PCB 복제, order_type, 도메인 분리) |
| [USD 다중통화 박제](concepts/usd-currency-stamping.md) | 원본 통화 보존 + KRW 환산 병기, 선정/발주 시 환율 박제, ExchangeRateService 추상화(Eximbank→Config fallback) (별칭: USD, 달러, 다중통화, 환율, exchange rate, mb_currency, ExchangeRateService, 한국수출입은행, @DynamicUpdate) |
| [외부 공급사 발주 추상화](concepts/external-supplier-ordering.md) | 공급사별 주문 API 차이를 DB 범용(mb_no·external_*·sku)은 그대로 두고 서비스만 인터페이스+레지스트리로 격리, 새 공급사=구현+설정 (별칭: external supplier, 다공급사, mb_no 라우팅, ExternalSupplierOrderService, Mouser, Digikey) |

## 빠른 참조

- **기본 경로:** `/smartbom/`
- **API 서버:** `VITE_SEARCH_SERVER_URL` (데이터), `VITE_SAMPLEPCB_URL` (인증 + 레거시)
- **스택:** Vue 3.5, Vue Router 5, TypeScript 5.9, Vite 8, Tailwind CSS 4
- **상태 관리:** 컴포저블 싱글톤 (Pinia/Vuex 없음)
- **인증:** sessionStorage의 JWT, SamplePCB PHP 세션을 통한 SSO

## 최근 변경

- 2026-06-27: **외부 공급사 발주(Mouser)** 토픽 + **외부 공급사 발주 추상화** 개념 신규 추가. Mouser Order API 연동 — BOM 발주 확정→POD 생성→미리보기→실주문(Cart/Order API). 다공급사 추상화(`ExternalSupplierOrderService`+mb_no 라우팅, Mouser 6253 첫 구현), SKU 박제(`SelectedPriceVO.sku`), 부분배송(OrderType=Rush, 재고분 Primary+백오더 Secondary 자사 FedEx 배송비 0), POD `external_*` 컬럼+마이그. `purchase-orders` 교차참조 갱신. **미리보기·부분배송 실검증 완료, 실주문 테스트 미완.** 커밋 754ec30(백엔드)·717a0da(프론트). 정본 doc `bom-order-mouser.md`·인수인계 `bom-order-mouser-handoff.md`.
- 2026-06-20: **PCB 선적 그룹 + 상업송장 생성기**(신규 토픽·개념 없음 — `shipment`에 흡수). PCB 물류 단위를 발주서 1건 → **선적 그룹**(같은 sender→receiver leg의 여러 견적건=발주서 묶음, `sp_shipment_group`)으로 승격, per-doc 보드/엔드포인트 제거하고 `PcbShipmentGroupBoard`+`/api/spShipmentGroups`로 전환(진행 머신·`ShipmentPanel` 무수정 공용). **그룹 선적 1건당 상업송장 자동 생성기**(`InvoiceEditorModal`) — 견적건 자동 채움+HS CODE/중량 편집 → 엑셀(백엔드 POI)/PDF(html2canvas-pro+jspdf) → `invoiceFile` 첨부, `sp_shipment.invoice_data`. `shipment`(대폭)·`pcb-partner-order`·`services-api`·`ui-foundation` 토픽, `bom-pcb-mirroring`(물류 단위 승격·PCB가 BOM 앞지름)·`master-dealer-intermediation`(그룹 leg=두-트랙 축) 개념 갱신. DDL 5건 수동·백엔드 재시작. 정본 doc `shipment-group.md`·`invoice-generator.md`.
- 2026-06-19: **USD 다중통화 박제** 개념 신규 추가 + 옛 결정 2건 정정. PCB USD 다중통화(통화=멤버속성, 원본 보존+환율 박제, ExchangeRateService 추상화), PCB EQ 승인 워크플로(발주서 status 5단계·RECEIVER/ORDERER 역할 교대·revert·MD fallback), MD PCB 견적 2단 중개(`PcbRfqDetailMaster`, sp_pcb_partner_order parent/selected_sub/margin), MD 발주목록 견적건 병합(`_searchGrouped`), 환율 설정 화면(`/pcb-exchange-rate`)을 반영. **정정**: "PCB 견적단계 MD는 일반 협력사" → 2단 중개 정식화, "관리자→MD 견적요청 미구현" → `includeMasterDealers`로 해결. `pcb-partner-order`(대폭)·`master-dealer`·`pcb-review`·`routing-auth`·`services-api`·`ui-foundation` 토픽, `master-dealer-intermediation`·`bom-pcb-mirroring`·`price-hierarchy`·`role-based-access` 개념 갱신. 메뉴 문구 변경(PCB 견적내역/PCB 주문내역).
- 2026-06-11 (2차): **PCB 협력사 흐름** 토픽 + **BOM→PCB 미러링** 개념 신규 추가. PCB 협력사 견적요청(diff 배정+PHP 메일)→견적 제출→선정(판매가 전파+스냅샷 원복)→발주(`sp_pcb_partner_order_document`, parent_mb_no 2단 중개)→물류(`sp_shipment.order_type` 공용화, 항목 배정 없는 PCB 보드) 전 흐름 반영. `pcb-review`(진입점·it_24 단일화·PCB 발주 목록), `shipment`(PCB 트랙), `master-dealer`(PCB 단순형 2단 중개), `routing-auth`(PCB 라우트 6개) 갱신.
- 2026-06-11: **PCB 검토** 토픽 + **세트수량 박제** 개념 신규 추가. 세트수량 박제 전환(수량이 단일 진실, getSetAware* 파생 계산 제거)을 `bom`/`rfq`/`서비스 & API`/`가격 계층`에 반영 — 견적 비교 탭은 적용 후 롤백(추천 최저 단가 단일 기준 복원). BOM/PCB 앱 모드 토글(`useAppMode`)을 `라우팅 & 인증`/`UI 기반`에, 관리자의 마스터딜러 하위 진행 readonly 가시화를 `마스터딜러`/`rfq`에 반영.
- 2026-06-07: **마스터딜러** 토픽 + **마스터딜러 중개 구조** 개념 신규 추가(관리자 ↔ 마스터딜러 ↔ 하위 협력사 2단 중개, `parent_mb_no` 계층, 마진 박제). `역할 기반 접근`을 4역할(MASTER_DEALER 추가)+`forcedRole`로, `가격 계층`에 마진 박제 추가. `rfq`/`purchase-orders`/`shipment`/`라우팅 & 인증`에 마스터딜러 분기·격리 교차참조. `shipment`에 주문건 그룹화(입고→출고) 반영. `doc/master-dealer*.md` 5개 전수 반영.
- 2026-06-05: **물류/선적** 토픽 신규 추가(발주서당 N선적·항목 단위 배정·6단계 역할 교대 진행). `서비스 & API`에 `uploadService`/`shipmentService`, `라우팅 & 인증`에 `/shipment-tracking`, `역할 기반 접근`에 역할 교대 진행 패턴 반영. `schema.md` 신규 생성.

---

*컴파일: 2026-06-27 | 13개 토픽 | 8개 개념*
