# PCB 협력사 흐름 (견적요청 → 선정 → 발주 → 물류)

## Purpose

PCB 제작 견적(쇼핑몰 장바구니 건)에 대한 **협력사 거래 전체 생명주기**를 담당하는 모듈이다. BOM 도메인의 RFQ → 선정 → 발주 → 물류/선적 흐름을 PCB에 미러링했으며, **PCB는 거래가 견적 1건**(부품 항목 리스트가 없음)이라 모든 단계가 BOM보다 단순하다.

```
관리자: PCB 검토 상세 → [협력사 견적요청] (sp_pcb_partner_order, diff 배정 + PHP 메일)
협력사: PCB RFQ 내역 → 상세에서 견적가 제출 ('협력사 견적완료')
관리자: 견적 비교 → [선정] (판매가 입력 → it_price/카트/주문서 전파) → [발주] (sp_pcb_partner_order_document)
마스터딜러: 수주건 발주서에서 하위 협력사 재발주 (parent_mb_no=MD)
양측:   PCB 물류/선적 — 발주서당 N선적, 6단계 역할 교대 (BOM ShipmentPanel 공용)
```

의존 주체: [PCB 검토](pcb-review.md)(진입점·선정 UI), [물류/선적](shipment.md)(진행 머신 공용), [마스터딜러](master-dealer.md)(2단 중개). 횡단 개념은 [BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)·[마스터딜러 중개 구조](../concepts/master-dealer-intermediation.md).

## Architecture

**프론트 주요 파일 (단계 순):**
- `src/views/PcbReviewDetail.vue` — 관리자 진입점: 협력사 견적요청 버튼(+`PartnerQuoteModal`), 협력사 견적 현황 카드(선정/취소), 선정 행 [발주] 버튼(+`PcbOrderModal`), PCB 발주 현황 카드
- `src/components/bom/PartnerQuoteModal.vue` — BOM과 공유. `preselectedMbNos` prop으로 기존 배정을 미리 체크, 기존 배정이 있으면 빈 제출(전체 해제)도 허용
- `src/views/PcbRfqHistory.vue` — PCB RFQ 내역(`/pcb-rfq-history`): 관리자=견적건(it_id) 그룹 뷰(`_searchGrouped`), 협력사/마스터딜러=본인 플랫 목록(`_search`)
- `src/views/PcbRfqDetail.vue` — 협력사 견적 제출 상세: 견적가+메모 입력(레거시 estimate_form_spec.php 규칙 — '협력사 견적요청'~'협력사 견적완료' 상태에서만 수정), `SPEC_ROWS` 제작사양, PCB 파일 다운로드
- `src/views/PcbShopOrder.vue` — PCB 발주 목록(`/pcb-shop-order`): 고객 주문(g5_shop_order, `caId=10`) 목록. 상세보기→PcbReviewDetail, 견적서→`PcbEstimatePrintModal`
- `src/components/pcb/PcbOrderModal.vue` — 발주 모달 공용(관리자 발주 + MD 재발주): 발주가(기본=견적가)·결제조건·송금완료·납기일·메모·첨부 1개. `initial` prop으로 기존 발주서 수정 프리필
- `src/views/PcbPurchaseOrderHistory.vue` — PCB 발주 내역(`/pcb-purchase-order-history`): 역할 공용, MD는 수주/재발주 구분 배지, 선적 진행 배지
- `src/views/PcbPurchaseOrderDetail.vue` — PCB 발주서 상세: 발주 정보·첨부·제작사양·선적 요약 + **MD 수주건이면 하위 협력사 재발주 섹션**(`myPartnerSummaries` SelectBox + 재발주 현황 테이블)
- `src/views/PcbShipmentTracking.vue` + `src/components/shipment/PcbShipmentDocBoard.vue` — PCB 물류/선적 → [물류/선적](shipment.md)
- `src/types/pcbPartnerOrderDoc.ts` — `PcbPartnerOrderDoc` 타입 + `partnerLabelOf`/`senderLabelOf`(parent=0 → 'SamplePCB') 헬퍼

**백엔드 (`samplepcb_xpse`):**
- 견적: `SpPcbPartnerOrder`(엔티티) / `SpPcbPartnerOrderService` / `SpPcbPartnerOrderResource` (`/api/spPcbPartnerOrders`)
- 발주: `SpPcbPartnerOrderDocument` / `SpPcbPartnerOrderDocumentService` / `SpPcbPartnerOrderDocResource` (`/api/spPcbPartnerOrderDocs`)
- 메일: 레거시 PHP `samplepcb_php/api/partner.php?w=sendPcbEstimateMail` — 프론트가 xpse 등록 성공 후 쿠키 인증(`credentials:'include'`)으로 직접 호출, 신규 추가분(`addedMbNoList`)에게만 발송

## Talks To

- **검색 서버 API** (`VITE_SEARCH_SERVER_URL`, `authFetch`): 아래 API Surface 전부
- **레거시 PHP** (`VITE_SAMPLEPCB_URL`): RFQ 메일 발송(위). xpse에는 메일 기능이 없다(Spring Mail 미포함)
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
| POST | `/{id}/quote` | 협력사 견적가/메모 제출 → '협력사 견적완료' 전환 |
| POST | `/{id}/select` | 관리자 선정: 판매가 전파 + 스냅샷 보관, 나머지 '미선정' 보존 |
| POST | `/{id}/unselect` | 선정 취소: meta_item 스냅샷(`selectSnapshot`)으로 판매가 원복 |
| GET | `/byItId/{itId}` | it_id의 배정 목록(관리자, PcbReviewDetail 현황 카드) |

**발주~물류 단계 — `/api/spPcbPartnerOrderDocs`:**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| POST | `/` | 발주서 upsert — UK(it_id, mb_no, parent_mb_no). 관리자=parent 0, MD=parent 본인, 일반 협력사 403. files 전달 시에만 첨부 전체 교체(null=유지) |
| GET | `/_search` | 발주 내역+물류 공용 목록(격리: 관리자 parent=0 / 협력사 본인 / MD 두 트랙). 선적 집계(`shipmentCount`/`doneCount`) 포함 |
| GET | `/{id}` | 상세(카트 스펙 + 첨부 + MD subOrders) |
| GET | `/byItId/{itId}` | 관리자 — 견적건의 직접 발주 현황(발주됨 표시용) |
| GET/POST | `/{id}/shipments` | PCB 선적 보드 조회/생성(`order_type='PCB'`, shipQty 기록) |

- 선적 **진행/삭제는 기존 `/api/spShipments/{id}/progress`·`DELETE`를 그대로 공용** — shipmentId가 전역 유일이라 분기 불필요
- MD 소속 조회: `GET /api/masterDealerPartners/myPartnerSummaries`(회사명 포함) → [마스터딜러](master-dealer.md)

## Data

**`sp_pcb_partner_order` (견적행, MyISAM):** `it_id`, `partner_mb_no`, `status`(한글 리터럴), `is_select_partner`, `price`(견적가), `meta_item`(선정 스냅샷 JSON), `memo`, `forwarder/shipping/tracking`(레거시 잔재, 신규 물류는 미사용). UK(it_id, partner_mb_no). 레거시 `sp_partner_order`에서 PCB 건만 분리한 신규 테이블 — PHP 협력사 화면은 더 이상 호환되지 않는다(의도된 결정).

**status 전이:** `협력사 견적요청` → `협력사 견적완료`(quote 제출) → `견적완료`(선정) / `미선정`(보존 — 레거시는 삭제했음). 취소 시 견적가 유무에 따라 앞 두 상태로 복귀.

**`sp_pcb_partner_order_document` (발주서, MyISAM):** `it_id`, `mb_no`, `parent_mb_no`(0=관리자 직접), `pcb_partner_order_id`(견적행 링크, MD 재발주는 null 가능), `status`(기본 '발주접수'), `order_price`, `payment_terms`, `remitted_at`, `delivery_date`, `memo`. UK(it_id, mb_no, parent_mb_no). **POI(발주 항목) 테이블 없음** — 발주서 자체가 항목.

**고객 견적상태 `it_24`** (g5_shop_item): `견적접수`/`견적확인중`/`견적완료` — 자동 전환(요청 등록·선정 취소→견적확인중, 선정→견적완료) + PcbReviewDetail 헤더 SelectBox 수동 변경. `ct_status`(카트 상태)·`sp_pcb_partner_order.status`(협력사 RFQ 상태)와 3종 구분 주의.

**선적:** `sp_shipment`(order_type='PCB') + 첨부 `sp_file`(refType='shipment') — [물류/선적](shipment.md). 발주 첨부는 `sp_file`(refType='pcb_partner_order_document').

**마이그레이션(수동 SQL):** `create_sp_pcb_partner_order.sql`(사용자 직접 생성), `create_sp_pcb_partner_order_document.sql`, `alter_sp_shipment_order_type.sql`.

## Key Decisions

- **BOM 흐름 미러링 + PCB 단순화:** 테이블·API·화면을 BOM과 분리해 신설하되(`sp_pcb_*`, `Pcb*` 페이지 클론), 거래가 견적 1건이라 POI/항목 배정/비교 패널이 없다. 진행 머신(6단계 선적)만 공용. → [BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)
- **PHP 비호환 감수:** 레거시 `sp_partner_order`를 계속 쓰는 대신 PCB 전용 테이블로 분리 — "PHP 프로젝트는 동작 안 해도 됨" 결정. 단 status 한글 리터럴은 레거시 체계 그대로 유지.
- **diff 배정(레거시 delete-then-insert 대체):** 빠진 협력사만 삭제, 새 협력사만 추가 — 진행 중인 협력사 견적 데이터 보존. 메일은 신규 추가분에게만.
- **선정 = 판매가 전파 + 스냅샷:** 선정 시 it_price/카트/주문서로 판매가를 전파하면서 덮어쓰기 전 값을 `meta_item`에 JSON 스냅샷으로 보관 → 선정 취소 시 원복. 미선정 협력사는 삭제 대신 '미선정' 상태로 이력 보존.
- **발주는 (it_id, mb_no, parent) upsert:** 같은 협력사 재발주 = 기존 발주서 갱신(실수 정정 용이, MyISAM 무롤백 환경에서 안전한 멱등 연산). 첨부는 files 필드가 전달된 경우에만 교체.
- **마스터딜러는 견적 단계에선 일반 협력사:** BOM처럼 하위 재견적+마진 박제 기계를 만들지 않고, MD가 직접 견적가(마진 포함)를 입력한다. 2단 중개는 발주(수주건 상세에서 하위 선택+발주가 입력 재발주)와 물류 두 트랙에만 적용. 하위 재견적은 추후 확장(sp_pcb_partner_order에 parent_mb_no 추가)으로 남김.
- **개인정보 서버측 제거:** 협력사/MD에게 내려가는 상세에서 주문자 연락처·이메일·판매가(priceSummary)를 백엔드가 null 처리 — 프론트 숨김이 아니라 응답에서 제거.
- **발주 진입은 선정 후:** [발주] 버튼은 선정(✓)된 협력사 행에만 노출. 고객 주문(PcbShopOrder) 여부와는 독립 — 게이팅하지 않고 관리자 재량.

## Gotchas

- **MyISAM 무롤백:** 두 테이블 모두 MyISAM이라 트랜잭션 실패 시 부분 반영될 수 있다. 선정의 판매가 전파 중 오류가 나면 "선정 취소 후 재선정"으로 복구한다(과거 ct_select_time NOT NULL 사례).
- **@DynamicUpdate 함정(공유):** 선정/취소가 만지는 그누보드 테이블(G5ShopCart/Item/Order)은 zero-date 컬럼 때문에 @DynamicUpdate 필수 — 새 G5 엔티티 추가 시에도 동일.
- **status 3종 혼동 주의:** `ct_status`(카트) ↔ `it_24`(고객 견적상태) ↔ `sp_pcb_partner_order.status`(협력사 RFQ) ↔ `sp_pcb_partner_order_document.status`(발주서)는 전부 다른 컬럼이다.
- **'견적완료' 문자열 충돌:** 선정 상태(`STATUS_SELECTED`)와 it_24 견적상태가 같은 문자열 '견적완료'를 공유한다 — 레거시 호환 의도이지만 검색/필터 코드에서 어느 컬럼인지 명확히 할 것.
- **발주서 id와 BOM 발주서 id는 다른 테이블:** 선적 조회를 docId로만 하면 BOM/PCB가 섞인다 — 반드시 `order_type`과 함께 ([물류/선적](shipment.md) Gotchas).
- **메일 발송은 베스트 에포트:** xpse 등록 성공 후 PHP 메일이 실패해도 배정은 유지되고 토스트로 "(메일 발송 실패)"만 안내. 레거시 sendPartnerEstimateMail의 루프 내 include_once 버그(2회차부터 빈 본문)는 신규 sendPcbEstimateMail에서 수정됨.
- **PCB RFQ 페이징은 1-base:** `PcbRfqHistory`/`PcbPurchaseOrderHistory`는 `page=currentPage`(1-base) 전송 — `ShopOrderList`류(0-base)와 컨벤션이 다르다.
- **MD가 PCB RFQ에 보이려면** 라우트는 열렸지만(`MASTER_DEALER` 추가), 견적요청 후보(`PartnerQuoteModal` → 그누보드 `/api/partner`)에 마스터딜러가 노출되는 문제는 BOM과 동일하게 미해결 과제다.

## Sources

- `src/views/PcbReviewDetail.vue`
- `src/views/PcbRfqHistory.vue`
- `src/views/PcbRfqDetail.vue`
- `src/views/PcbShopOrder.vue`
- `src/views/PcbPurchaseOrderHistory.vue`
- `src/views/PcbPurchaseOrderDetail.vue`
- `src/views/PcbShipmentTracking.vue`
- `src/components/pcb/PcbOrderModal.vue`
- `src/components/shipment/PcbShipmentDocBoard.vue`
- `src/components/bom/PartnerQuoteModal.vue`
- `src/types/pcbPartnerOrderDoc.ts`
- `src/types/pcbCart.ts`
- `src/router/index.ts`, `src/components/SideNav.vue`
- (백엔드 `samplepcb_xpse`) `SpPcbPartnerOrder*`, `SpPcbPartnerOrderDocument*`, `SpShipment`, `G5ShopCartService`(it_24)
- (마이그레이션) `create_sp_pcb_partner_order_document.sql`, `alter_sp_shipment_order_type.sql`
- (레거시 `samplepcb_php`) `api/partner.php`(sendPcbEstimateMail)
