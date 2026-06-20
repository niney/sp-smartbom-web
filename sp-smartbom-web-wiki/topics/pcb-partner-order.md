# PCB 협력사 흐름 (견적요청 → 선정 → 발주 → 물류)

## Purpose

PCB 제작 견적(쇼핑몰 장바구니 건)에 대한 **협력사 거래 전체 생명주기**를 담당하는 모듈이다. BOM 도메인의 RFQ → 선정 → 발주 → 물류/선적 흐름을 PCB에 미러링했으며, **PCB는 거래가 견적 1건**(부품 항목 리스트가 없음)이라 모든 단계가 BOM보다 단순하다.

```
관리자: PCB 검토 상세 → [협력사 견적요청] (sp_pcb_partner_order, diff 배정 + PHP 메일)
협력사: PCB 견적내역 → 상세에서 견적가 제출 ('협력사 견적완료')
관리자: 견적 비교 → [선정] (판매가+환율 입력 → it_price/카트/주문서 전파) → [발주] (sp_pcb_partner_order_document)
마스터딜러: 받은 RFQ → 하위 재요청·선정+마진 회신 → 수주 후 하위에 발주 (견적·발주 모두 2단 중개)
발주 후:  EQ 승인요청 → EQ완료 → 생산시작 → 생산완료 (수주 협력사↔관리자 역할 교대, 한 칸 되돌리기)
양측:   PCB 물류/선적 — 여러 견적건을 선적 그룹으로 묶어 진행, 6단계 역할 교대 (BOM ShipmentPanel 공용) + 그룹 선적당 상업송장 자동 생성
```

의존 주체: [PCB 검토](pcb-review.md)(진입점·선정 UI), [물류/선적](shipment.md)(진행 머신 공용), [마스터딜러](master-dealer.md)(2단 중개). 횡단 개념은 [BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)·[마스터딜러 중개 구조](../concepts/master-dealer-intermediation.md)·[USD 다중통화 박제](../concepts/usd-currency-stamping.md).

> **2026-06-15~19 확장** — 초기(2026-06-11)엔 "발주는 단순 발주접수 상태, 견적 단계 MD는 일반 협력사"였으나 이후 세 갈래로 확장됐다: (1) **MD 견적 2단 중개** — PCB 견적도 하위 재요청+선정+마진 박제(별도 화면 `PcbRfqDetailMaster`), (2) **EQ 승인 워크플로** — 발주서가 `발주접수→EQ승인요청→EQ완료→생산시작→생산완료` 5단계 역할 교대 진행으로 확장, (3) **USD 다중통화** — 협력사별 통화(KRW/USD), 원본 보존 + 환율 박제. 이어 **2026-06-20** 물류가 발주서 단위에서 **선적 그룹**(여러 견적건 묶음) 단위로 전환되고 **그룹 선적당 상업송장 자동 생성기**가 추가됐다 → [물류/선적](shipment.md). 아래 본문은 확장 후 상태를 반영하며, 옛 결정의 정정은 Key Decisions에 표시한다.

## Architecture

**프론트 주요 파일 (단계 순):**
- `src/views/PcbReviewDetail.vue` — 관리자 진입점: 협력사 견적요청 버튼(+`PartnerQuoteModal`, `include-master-dealers`로 MD도 후보 노출), 협력사 견적 현황 카드(USD 배지·선정/취소), 선정 시 환율 자동조회→환산 KRW 미리보기, 선정 행 [발주] 버튼(+`PcbOrderModal`), PCB 발주 현황 카드
- `src/components/bom/PartnerQuoteModal.vue` — BOM과 공유. `preselectedMbNos`(기존 배정 미리 체크), `includeMasterDealers`(후보에 `/api/masterDealerPartners/masterDealers` 합쳐 마스터딜러 뱃지 노출), `showCurrency`(협력사별 통화 배치조회 + USD/KRW 토글). 기존 배정이 있으면 빈 제출(전체 해제)도 허용
- `src/views/PcbRfqHistory.vue` — PCB 견적내역(`/pcb-rfq-history`): 관리자=견적건(it_id) 그룹 뷰(`_searchGrouped`), 협력사/마스터딜러=본인 플랫 목록(`_search`)
- `src/views/PcbRfqDetail.vue` — 협력사 견적 제출 상세: 견적가(USD면 $·소수점 2자리)+메모 입력(레거시 estimate_form_spec.php 규칙 — '협력사 견적요청'~'협력사 견적완료' 상태에서만 수정), `SPEC_ROWS` 제작사양, PCB 파일 다운로드. 통화는 `detail.order.currency`
- `src/views/PcbRfqDetailMaster.vue` — **마스터딜러 전용 PCB RFQ 상세**(라우터가 역할로 분기): 받은 요청+PCB스펙 로드, 하위 협력사 단일 비교표(선정 라디오/견적가/상태/메모/첨부), 마진+최종가, [하위 협력사 견적요청](`PartnerQuoteModal allowedMbNos=myPartners`)·[저장](`/masterDealer/{id}/select`). 하위 통화/원본 승계
- `src/views/PcbShopOrder.vue` — PCB 주문내역(`/pcb-shop-order`): 고객 주문(g5_shop_order, `caId=10`) 목록. 상세보기→PcbReviewDetail, 견적서→`PcbEstimatePrintModal`
- `src/components/pcb/PcbOrderModal.vue` — 발주 모달 공용(관리자 발주 + MD 하위 발주): 발주가(기본=견적가)·결제조건·송금완료·납기일·메모·첨부 1개. `currency` prop(USD면 $·환율·환산 KRW 표시, 미전달=KRW), `initial` prop으로 기존 발주서 수정 프리필
- `src/components/pcb/PcbEqPanel.vue` + `src/types/pcbEqWorkflow.ts` — **EQ 승인/생산 워크플로 패널**: 5단계 진행 바·정방향 액션·반려·한 칸 되돌리기(`revert`)·EQ/Working 첨부 슬롯·이력. props `docId/status/myRole(RECEIVER|ORDERER)/eqFiles/eqHistory/fallback`. `pcbEqWorkflow.ts`가 상태→액션/되돌리기 매핑(`eqActionFor`/`eqRevertFor`)을 보유. `fallback`(MD 대신 진행)이면 액션 버튼을 보조 스타일로 약하게 표시
- `src/views/PcbPurchaseOrderHistory.vue` — PCB 발주 내역(`/pcb-purchase-order-history`): 역할 공용, MD는 `_searchGrouped`로 견적건 1행 병합(수주가→발주가+마진), 선적 진행 배지, **'⚡내 차례' 배지/필터**(EQ 역할 기준)
- `src/views/PcbPurchaseOrderDetail.vue` — PCB 발주서 상세: 발주 정보·첨부·제작사양·선적 요약 + **EQ 패널**(`:doc-id="eqDocId"` `:my-role="myEqRole"` `:fallback="eqFallback"`, 서버 위임값) + **MD 수주건이면 하위 협력사 발주 섹션**(견적 선정 하위로 자동 고정·프리필, [다른 하위로 변경] escape hatch)
- `src/views/ExchangeRateSetting.vue` — **환율 설정**(`/pcb-exchange-rate`, ADMIN): USD→KRW 기준 환율 조회/저장. 선정·발주 시 기본 환율로 제시되고 건별 조정·박제
- `src/views/PcbShipmentTracking.vue` + `src/components/shipment/PcbShipmentGroupBoard.vue` — PCB 물류/선적, **선적 그룹 모델**(여러 견적건=발주서를 한 물류 단위로). 구 per-doc 보드(`PcbShipmentDocBoard`) 대체 → [물류/선적](shipment.md)·doc `shipment-group.md`
- `src/types/pcbPartnerOrderDoc.ts` — `PcbPartnerOrderDoc` 타입(통화 필드 + `shipmentGroupId`/`shipmentId` 그룹 멤버십·배정 포함) + `partnerLabelOf`/`senderLabelOf`(parent=0 → 'SamplePCB')·`orderPriceText`(USD면 $원본, 아니면 원) 헬퍼

**백엔드 (`samplepcb_xpse`):**
- 견적: `SpPcbPartnerOrder`(엔티티, +parent_mb_no·selected_sub·margin·통화 3종) / `SpPcbPartnerOrderService` / `SpPcbPartnerOrderResource` (`/api/spPcbPartnerOrders`). MD 선정·격리는 `SpPcbPartnerOrderRepositoryImpl.buildSearchCondition`(관리자=parent 0, 협력사/MD=본인)
- 발주: `SpPcbPartnerOrderDocument`(+통화 3종) / `SpPcbPartnerOrderDocumentService`(EQ 전이/되돌리기/미러·내차례 카운트·MD prep) / `SpPcbPartnerOrderDocResource` (`/api/spPcbPartnerOrderDocs`)
- 환율: `ExchangeRateService`(인터페이스, `kr.co.samplepcb.xpse.service`) — `KoreaEximExchangeRateService`(@Primary, 한국수출입은행 AP01 USD tts·당일 캐시) → 실패/주말/공휴일/키 미설정 시 `ConfigExchangeRateService`(`g5_shop_default.de_usd_exchange_rate`, 기본 1350) **fallback**. `ExchangeRateResource`(`/api/exchangeRate`). 도메인 `oapi.koreaexim.go.kr`(2025.6.25 변경)
- 회원 통화: `g5_member.mb_currency`('KRW' 기본/'USD'), `G5Member` 엔티티에 `@DynamicUpdate`(zero-date 컬럼 회피)
- 메일: 레거시 PHP `samplepcb_php/api/partner.php?w=sendPcbEstimateMail` — 프론트가 xpse 등록 성공 후 쿠키 인증(`credentials:'include'`)으로 직접 호출, 신규 추가분(`addedMbNoList`)에게만 발송

## Talks To

- **검색 서버 API** (`VITE_SEARCH_SERVER_URL`, `authFetch`): 아래 API Surface 전부
- **레거시 PHP** (`VITE_SAMPLEPCB_URL`): RFQ 메일 발송(위) + 협력사 후보 목록(`/api/partner?w=rpl`, 통화는 xpse `partnerCurrencies`로 머지). xpse에는 메일 기능이 없다(Spring Mail 미포함)
- **한국수출입은행 환율 API**(백엔드→외부, `oapi.koreaexim.go.kr` AP01): xpse `KoreaEximExchangeRateService`가 USD tts 환율을 당일 1회 조회·캐시. 프론트는 xpse `/api/exchangeRate/usd`만 호출(외부 직접 호출 없음)
- **파일 서버** (`VITE_FILE_SERVER_URL`): 발주 첨부는 `uploadBomFile`(serviceType='bom'), 선적 첨부는 기존 `uploadShipmentFile` 공용 → [서비스 & API](services-api.md)
- **g5 쇼핑몰 테이블**: 선정 시 `g5_shop_item.it_price/it_24`, `g5_shop_cart.ct_price/ct_select`, `g5_shop_order.od_cart_price/od_send_cost/od_misu` 전파(레거시 ajax.estimate.php 복제, 부가세 `(int)` 버림)

## API Surface

**견적 단계 — `/api/spPcbPartnerOrders`:**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| POST | `/request` | 협력사 배정 diff 갱신(추가/삭제만, 유지 보존 — 레거시 delete-then-insert와 다름). 응답 `addedMbNoList`=메일 대상. 관리자 전용 |
| GET | `/_search` | RFQ 목록(비관리자는 본인 강제). 협력사·MD 공용 |
| GET | `/_searchGrouped` | 관리자 견적건(it_id) 단위 그룹 페이징 |
| GET | `/{id}/detail` | 상세(비관리자에겐 주문자 연락처·판매가 서버측 제거) |
| POST | `/{id}/quote` | 협력사 견적가(원본통화 number, 소수점)/메모 제출 → '협력사 견적완료'. USD면 원본만 저장(환율 미박제) |
| POST | `/{id}/select` | 관리자 선정: 판매가(KRW) 전파 + 스냅샷 보관, USD면 `exchangeRate` 필수(원가 KRW 환산·박제), 나머지 '미선정' 보존 |
| POST | `/{id}/unselect` | 선정 취소: meta_item 스냅샷(`selectSnapshot`)으로 판매가 원복 + USD 박제(price/rate) 원복 |
| GET | `/byItId/{itId}` | it_id의 배정 목록(관리자, PcbReviewDetail 현황 카드) |
| GET | `/masterDealer/{id}/subs` | **(MD)** 자기 RFQ 행 기준 `parent_mb_no=나` 하위 협력사 견적(첨부 포함) |
| POST | `/masterDealer/{id}/select` | **(MD)** `{subPartnerOrderId, marginRate}` — 자기 행 `price=round(하위가×(1+마진))` 박제, USD면 하위 통화/원본 승계. null=선정 해제 |
| POST | `/partnerCurrencies` | **(관리자)** 통화 배치조회 `{mbNos}`→`{mbNo:'KRW'\|'USD'}`. 협력사 목록이 PHP라 xpse가 통화만 머지 |
| POST | `/partner/{mbNo}/currency` | **(관리자)** 협력사 통화 설정 `{currency}` (g5_member, `@DynamicUpdate`) |

**발주~물류 단계 — `/api/spPcbPartnerOrderDocs`:**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| POST | `/` | 발주서 upsert — UK(it_id, mb_no, parent_mb_no). 관리자=parent 0, MD=parent 본인, 일반 협력사 403. 발주가(원본통화 number)+USD면 `exchangeRate`. files 전달 시에만 첨부 전체 교체(null=유지) |
| GET | `/_search` | 발주 내역+물류 공용 목록(격리: 관리자 parent=0 / 협력사 본인 / MD 두 트랙). 선적 집계(`shipmentCount`/`doneCount`) 포함 |
| GET | `/_searchGrouped` | **(MD)** 견적건(it_id) 단위 그룹 — `inbound`(수주)/`outbound`(발주) 1행 병합 |
| GET | `/{id}` | 상세(카트 스펙 + 첨부 + MD subOrders + EQ 위임값 `eqDocId`/`myEqRole`/`eqFallback`/`viaMasterDealer` + MD 발주 prep `SelectedSubPrep`) |
| GET | `/byItId/{itId}` | 관리자 — 견적건의 직접 발주 현황(발주됨 표시용) |
| GET | `/myTurnCount` | **EQ 내 차례 카운트**(SideNav 배지): 관리자=EQ승인요청 수(미러 포함), 협력사=생산 차례, MD=0(다리) |
| POST | `/{id}/eq-request` | **(RECEIVER)** 발주접수→EQ승인요청, EQ/Working 첨부 슬롯 |
| POST | `/{id}/eq-approve` · `/{id}/eq-reject` | **(ORDERER=관리자)** EQ 승인(→EQ완료) / 반려(→발주접수) |
| POST | `/{id}/production-start` · `/{id}/production-complete` | **(RECEIVER)** 생산시작 / 생산완료 |
| POST | `/{id}/revert` | 한 칸 되돌리기(직전 상태로, 그 전이 주체만) |

- ~~`GET/POST /{id}/shipments`~~ (PCB per-doc 선적 보드/생성) **제거됨** — PCB 물류가 발주서 단위에서 **선적 그룹** 단위로 전환(2026-06-20). 그룹 API는 `/api/spShipmentGroups/*`, 발주서 멤버십/배정은 `doc.shipment_group_id`/`doc.shipment_id`. 발주 취소/삭제 cascade는 `shipmentGroupService.detachDocs`로 그룹/빈 선적 정리, 발주서 선적 집계(`enrichShipmentCounts`)·생산완료 되돌리기 가드는 `doc.shipment_id` 기준. → [물류/선적](shipment.md)
- 선적 **진행/삭제는 기존 `/api/spShipments/{id}/progress`·`DELETE`를 그대로 공용** — shipmentId가 전역 유일이라 분기 불필요
- MD 소속 조회: `GET /api/masterDealerPartners/myPartnerSummaries`(회사명 포함) → [마스터딜러](master-dealer.md)

**환율 — `/api/exchangeRate`:**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| GET | `/usd` | USD→KRW 환율(prefill, 로그인 공통). Eximbank 우선·Config fallback |
| POST | `/usd` | `{rate}` 관리자 수동 override → Config(`g5_shop_default`) 저장(다음 fallback) |

## Data

**`sp_pcb_partner_order` (견적행, MyISAM):** `it_id`, `partner_mb_no`, `parent_mb_no`(0=관리자 직접/그 외=MD 하위요청), `status`(한글 리터럴), `is_select_partner`, `price`(견적가, **KRW 환산** — USD는 선정 전 null), `selected_sub_partner_order_id`·`margin_rate`(MD 행 전용 하위 선정+마진), `currency`('KRW'/'USD')·`price_original`(DECIMAL15,2 원본 USD)·`exchange_rate`(DECIMAL10,2 선정 시 박제), `meta_item`(선정 스냅샷 JSON), `memo`, `forwarder/shipping/tracking`(레거시 잔재, 신규 물류는 미사용). UK(it_id, partner_mb_no) → **UK(it_id, partner_mb_no, parent_mb_no)**. 레거시 `sp_partner_order`에서 PCB 건만 분리한 신규 테이블 — PHP 협력사 화면은 더 이상 호환되지 않는다(의도된 결정).

**status 전이:** `협력사 견적요청` → `협력사 견적완료`(quote 제출) → `견적완료`(선정) / `미선정`(보존 — 레거시는 삭제했음). 취소 시 견적가 유무에 따라 앞 두 상태로 복귀.

**`sp_pcb_partner_order_document` (발주서, MyISAM):** `it_id`, `mb_no`, `parent_mb_no`(0=관리자 직접), `pcb_partner_order_id`(견적행 링크, MD 발주는 null 가능), `status`(기본 '발주접수', **EQ 5단계 진행 머신 재사용**), `order_price`(KRW 환산)·`order_currency`·`order_price_original`·`order_exchange_rate`(USD 발주), `payment_terms`, `remitted_at`, `delivery_date`, `memo` + EQ 첨부/이력 필드 + `shipment_group_id`(선적 그룹 멤버십, NULL=미배치 풀)·`shipment_id`(그룹 안 배정 물리 선적, NULL=미배정). UK(it_id, mb_no, parent_mb_no). **POI(발주 항목) 테이블 없음** — 발주서 자체가 항목이자 **물류 배정 단위**(BOM의 항목 역할).

**EQ status 전이(발주서):** `발주접수` → `EQ승인요청`(RECEIVER, EQ/Working 첨부) → `EQ완료`(ORDERER 승인 / 반려 시 발주접수 복귀) → `생산시작`(RECEIVER) → `생산완료`(RECEIVER). 각 단계 `revert`로 한 칸 되돌리기. 별도 status 컬럼 없이 발주서 `status` 재사용(DB 변경 없음). MD 경유 발주서(A)는 하위(B) 상태를 **미러**.

**통화 인프라:** `g5_member.mb_currency`('KRW' 기본/'USD' — 관리자가 지정), `g5_shop_default.de_usd_exchange_rate`(Config 환율·Eximbank fallback 저장소). **원본 통화 보존 모델** — `price`/`order_price`(INT, KRW)는 기존 표시/전파 로직 무변경 목적으로 유지하고 원본·환율을 옆 컬럼에 박제 → [USD 다중통화 박제](../concepts/usd-currency-stamping.md).

**고객 견적상태 `it_24`** (g5_shop_item): `견적접수`/`견적확인중`/`견적완료` — 자동 전환(요청 등록·선정 취소→견적확인중, 선정→견적완료) + PcbReviewDetail 헤더 SelectBox 수동 변경. `ct_status`(카트 상태)·`sp_pcb_partner_order.status`(협력사 RFQ 상태)와 3종 구분 주의.

**선적:** PCB 물류는 **선적 그룹**(`sp_shipment_group`) 단위 — 같은 leg(sender→receiver)의 발주서들을 묶고, 그룹 안 물리 선적(`sp_shipment` order_type='PCB')에 발주서를 배정(`doc.shipment_id`)한다. 그룹 선적은 `partner_order_document_id`가 NULL(다건 포괄). 첨부는 `sp_file`(refType='shipment'), 발주 첨부는 `sp_file`(refType='pcb_partner_order_document'). 그룹 선적 1건당 상업송장(인보이스) 자동 생성기(`sp_shipment.invoice_data`) — [물류/선적](shipment.md)·doc `shipment-group.md`/`invoice-generator.md`.

**마이그레이션(수동 SQL):** `create_sp_pcb_partner_order.sql`(사용자 직접 생성), `create_sp_pcb_partner_order_document.sql`, `alter_sp_shipment_order_type.sql`, `alter_sp_pcb_partner_order_masterdealer.sql`(parent/selected_sub/margin + UK 재정의), `alter_pcb_usd_support.sql`(통화 컬럼 — MyISAM이라 ADD COLUMN만), `create_sp_shipment_group.sql`·`alter_sp_pcb_partner_order_document_shipment_group.sql`·`alter_sp_shipment_shipment_group.sql`(선적 그룹), `alter_sp_shipment_invoice_data.sql`(인보이스). 통화 토글의 G5Member `@DynamicUpdate`는 코드만(DDL 불필요).

## Key Decisions

- **BOM 흐름 미러링 + PCB 단순화:** 테이블·API·화면을 BOM과 분리해 신설하되(`sp_pcb_*`, `Pcb*` 페이지 클론), 거래가 견적 1건이라 POI/항목 배정/비교 패널이 없다. 진행 머신(6단계 선적)만 공용. → [BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)
- **PHP 비호환 감수:** 레거시 `sp_partner_order`를 계속 쓰는 대신 PCB 전용 테이블로 분리 — "PHP 프로젝트는 동작 안 해도 됨" 결정. 단 status 한글 리터럴은 레거시 체계 그대로 유지.
- **diff 배정(레거시 delete-then-insert 대체):** 빠진 협력사만 삭제, 새 협력사만 추가 — 진행 중인 협력사 견적 데이터 보존. 메일은 신규 추가분에게만.
- **선정 = 판매가 전파 + 스냅샷:** 선정 시 it_price/카트/주문서로 판매가를 전파하면서 덮어쓰기 전 값을 `meta_item`에 JSON 스냅샷으로 보관 → 선정 취소 시 원복. 미선정 협력사는 삭제 대신 '미선정' 상태로 이력 보존.
- **발주는 (it_id, mb_no, parent) upsert:** 같은 협력사 재발주 = 기존 발주서 갱신(실수 정정 용이, MyISAM 무롤백 환경에서 안전한 멱등 연산). 첨부는 files 필드가 전달된 경우에만 교체.
- **~~마스터딜러는 견적 단계에선 일반 협력사~~ → PCB 견적도 2단 중개로 정식화 (2026-06-15, 옛 결정 정정):** 초기엔 "MD가 직접 견적가(마진 포함) 입력, 하위 재견적은 추후 확장"으로 남겼으나, `sp_pcb_partner_order`에 `parent_mb_no`/`selected_sub_partner_order_id`/`margin_rate`를 추가해 BOM과 같은 2단 중개를 도입했다. **단 BOM보다 단순** — PCB는 flat 1행(it_id×협력사, 단일 price)이라 부품별 PEI 루프가 없고, MD 전용 화면 `PcbRfqDetailMaster`(라우터 역할 분기)가 하위 단일 비교표·라디오 선정·마진을 처리한다. 회신가 = 하위 선정가 ×(1+마진) 를 `price`에 박제. 자세히는 doc `master-dealer-pcb-estimate.md`·[마스터딜러](master-dealer.md)·[중개 구조](../concepts/master-dealer-intermediation.md).
- **EQ 승인 워크플로 = 발주서 status 진행 머신 (2026-06-15):** 발주서가 단순 '발주접수'에 머무르지 않고 `발주접수→EQ승인요청→EQ완료→생산시작→생산완료` 5단계로 진행한다. **RECEIVER**(수주자=발주서 mb_no)가 EQ 올림·생산, **ORDERER**(관리자)가 승인·반려. 각 단계 한 칸 `revert` 가능. 상태/액션 매핑은 프론트 `pcbEqWorkflow.ts`가 단일 진실, 패널은 `PcbEqPanel`. DB 변경 없이 기존 status 재사용. MD 경유(견적 1건=하위 1곳)는 **하위 발주서 B에서만** 진행하고 관리자 발주서 A는 B를 미러, MD는 다리(생산은 하위+MD fallback, 승인은 관리자만). → [역할 기반 접근](../concepts/role-based-access.md)
- **'내 차례' 인지:** 발주 내역 목록 배지/필터 + SideNav 메뉴 카운트 배지(`myTurnCount`)로 EQ에서 현재 사용자가 행동할 발주서를 노출한다. 역할별 차례: 관리자=EQ승인요청(미러 포함), 협력사=생산, MD=없음(다리).
- **USD 다중통화 = 원본 보존 + 환율 박제 (2026-06-18~19):** 통화 주체는 협력사 멤버 속성(`g5_member.mb_currency`). 협력사 견적 입력 시 USD 원본만 저장(환율 미박제), 관리자가 선정/발주 시 자동조회 환율을 확정·조정해 행에 박제하고 `price`/`order_price`는 KRW 환산가로 유지한다. 고객측 전파(`applySellPrice`→g5_shop_item/cart/order)는 **KRW만, 무변경**. MD-하위는 **통화 일치 모델**(혼재 거부 가드). → [USD 다중통화 박제](../concepts/usd-currency-stamping.md)
- **MD 발주 내역 견적건 1행 병합:** MD는 한 견적건에 수주(관리자→MD)·발주(MD→하위) 2행이 생기므로 목록을 `_searchGrouped`로 it_id 단위 1행 병합(거래처 중개체인/수주가→발주가+마진/단일 상태 미러), 클릭 시 수주(허브) 상세. 관리자·협력사는 기존 플랫 목록 유지.
- **MD 하위 발주 = 견적 선정 자동 고정:** 발주 단계의 옛 "하위 재발주(자유 드롭다운)"를 "견적 선정 하위로 자동 고정(프리필)"으로 교체. 발주가는 하위 견적가 프리필(수정 가능), **마진은 하위 발주가에 붙지 않음**(마진은 MD→관리자 회신가에만 박제). 선정과 다른 하위로 보내야 하면 [다른 하위로 변경] escape hatch. 발주서 상세 응답에 `SelectedSubPrep`을 동봉(별도 prep 엔드포인트 없음).
- **개인정보 서버측 제거:** 협력사/MD에게 내려가는 상세에서 주문자 연락처·이메일·판매가(priceSummary)를 백엔드가 null 처리 — 프론트 숨김이 아니라 응답에서 제거.
- **발주 진입은 선정 후:** [발주] 버튼은 선정(✓)된 협력사 행에만 노출. 고객 주문(PcbShopOrder) 여부와는 독립 — 게이팅하지 않고 관리자 재량.

## Gotchas

- **MyISAM 무롤백:** 두 테이블 모두 MyISAM이라 트랜잭션 실패 시 부분 반영될 수 있다. 선정의 판매가 전파 중 오류가 나면 "선정 취소 후 재선정"으로 복구한다(과거 ct_select_time NOT NULL 사례).
- **@DynamicUpdate 함정(공유):** 그누보드 테이블은 zero-date 컬럼(`0000-00-00`을 JDBC가 null로 읽음) 때문에 전체 UPDATE 시 NOT NULL 위반이 난다 — `@DynamicUpdate`로 변경 컬럼만 UPDATE해야 한다. 선정/취소가 만지는 G5ShopCart/Item/Order에 이어, **통화 토글(`/partner/{mbNo}/currency`)이 `g5_member`를 UPDATE하는 첫 경로라 G5Member에도 추가**됐다(`mb_open_date` 위반으로 드러남, 코드만 수정·DDL 불필요). 새 G5 엔티티 추가 시 동일 주의.
- **status 3종 혼동 주의:** `ct_status`(카트) ↔ `it_24`(고객 견적상태) ↔ `sp_pcb_partner_order.status`(협력사 RFQ) ↔ `sp_pcb_partner_order_document.status`(발주서)는 전부 다른 컬럼이다.
- **'견적완료' 문자열 충돌:** 선정 상태(`STATUS_SELECTED`)와 it_24 견적상태가 같은 문자열 '견적완료'를 공유한다 — 레거시 호환 의도이지만 검색/필터 코드에서 어느 컬럼인지 명확히 할 것.
- **발주서 id와 BOM 발주서 id는 다른 테이블:** 선적 조회를 docId로만 하면 BOM/PCB가 섞인다 — 반드시 `order_type`과 함께 ([물류/선적](shipment.md) Gotchas).
- **메일 발송은 베스트 에포트:** xpse 등록 성공 후 PHP 메일이 실패해도 배정은 유지되고 토스트로 "(메일 발송 실패)"만 안내. 레거시 sendPartnerEstimateMail의 루프 내 include_once 버그(2회차부터 빈 본문)는 신규 sendPcbEstimateMail에서 수정됨.
- **PCB RFQ 페이징은 1-base:** `PcbRfqHistory`/`PcbPurchaseOrderHistory`는 `page=currentPage`(1-base) 전송 — `ShopOrderList`류(0-base)와 컨벤션이 다르다.
- **~~MD가 견적요청 후보에 안 보임~~ (해결됨):** `PartnerQuoteModal`의 `includeMasterDealers` prop이 후보에 `/api/masterDealerPartners/masterDealers`를 합쳐 노출한다 — **PCB(`PcbReviewDetail`)는 적용 완료**, BOM 검토 모달은 prop opt-in만 하면 됨.
- **USD 가격 표시는 목록까지 전수 통화 분기:** 가격 표시 지점은 전부 통화 헬퍼로 분기해야 한다(발주가=`orderPriceText`, 견적가=`quotePriceText`/`partnerPriceText`). 빠뜨리면 KRW 포맷으로 표시되는데, **USD 견적은 선정 전 `price`(KRW)가 null이라 `formatPrice`가 '-'로 사라진다.** 적용처: PcbReviewDetail(견적/발주 현황), PcbPurchaseOrderDetail(order/sub), PcbPurchaseOrderHistory(일반목록; MD그룹은 1단계 KRW 유지), PcbRfqHistory(그룹/플랫).
- **MD-하위 통화 일치 모델:** MD와 하위 협력사 통화가 다르면 거부 가드가 작동한다(혼재 미지원). 하위 통화 지정은 **관리자만**(MD는 표시만) — MD는 관리자 전용 `partnerCurrencies` API를 못 쓰므로 `SelectedSubPrep`의 `subCurrency`/`subPriceOriginal`로 발주 화면이 통화를 인지한다.
- **협력사 통화는 PHP 목록 + xpse 머지:** `PartnerQuoteModal` 후보는 레거시 PHP(`/api/partner?w=rpl`)에서 오므로 통화는 xpse `partnerCurrencies`(배치조회)로 머지한다. 직접 발주(`directOrderMbNo`)는 PHP라 통화가 없어 `partnerCurrencies` 단건 조회. 백엔드 `resolveCurrency`: 제출된 견적은 박제 currency, 미제출은 협력사 mb_currency.

## Sources

- `src/views/PcbReviewDetail.vue`
- `src/views/PcbRfqHistory.vue`
- `src/views/PcbRfqDetail.vue`
- `src/views/PcbRfqDetailMaster.vue`
- `src/views/PcbShopOrder.vue`
- `src/views/PcbPurchaseOrderHistory.vue`
- `src/views/PcbPurchaseOrderDetail.vue`
- `src/views/PcbShipmentTracking.vue`
- `src/views/ExchangeRateSetting.vue`
- `src/components/pcb/PcbOrderModal.vue`
- `src/components/pcb/PcbEqPanel.vue`
- `src/components/shipment/PcbShipmentGroupBoard.vue`, `src/components/shipment/InvoiceEditorModal.vue`
- `src/components/bom/PartnerQuoteModal.vue`
- `src/types/pcbPartnerOrderDoc.ts`
- `src/types/pcbEqWorkflow.ts`
- `src/types/pcbCart.ts`
- `src/router/index.ts`, `src/components/SideNav.vue`, `src/main.ts`(아이콘)
- `doc/master-dealer-pcb-estimate.md` (PCB 견적 2단 중개·발주 연계·EQ 단일화 전수), `doc/shipment-group.md`(선적 그룹 정본), `doc/invoice-generator.md`(상업송장 생성기 정본)
- (백엔드 `samplepcb_xpse`) `SpPcbPartnerOrder*`(parent/selected_sub/margin·통화), `SpPcbPartnerOrderDocument*`(EQ 전이·미러·prep·shipment_group_id/shipment_id), `ExchangeRateService`/`KoreaEximExchangeRateService`/`ConfigExchangeRateService`/`ExchangeRateResource`, `G5Member`(@DynamicUpdate·mb_currency), `G5ShopDefaultRepository`(환율), `SpShipment`, `SpShipmentGroup*`(선적 그룹), `SpShipmentInvoice*`/`SpInvoiceXlsxRenderer`(송장), `G5ShopCartService`(it_24)
- (마이그레이션) `create_sp_pcb_partner_order_document.sql`, `alter_sp_shipment_order_type.sql`, `alter_sp_pcb_partner_order_masterdealer.sql`, `alter_pcb_usd_support.sql`, `create_sp_shipment_group.sql`, `alter_sp_pcb_partner_order_document_shipment_group.sql`, `alter_sp_shipment_shipment_group.sql`, `alter_sp_shipment_invoice_data.sql`
- (레거시 `samplepcb_php`) `api/partner.php`(sendPcbEstimateMail·`?w=rpl` 협력사 목록)
