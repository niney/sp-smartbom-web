# RFQ 내역 — 데이터 레퍼런스 (테이블 · 컬럼 · DTO 필드)

협력사 견적서(PED)/견적 항목(PEI) 중심의 엔티티 컬럼·API 응답 필드 매핑. 로직은 [rfq-backend.md](./rfq-backend.md).

## 1. 핵심 테이블

### sp_partner_estimate_document (PED — 협력사 견적서)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long | RfqDetail의 `:id`, RFQ내역 서브행 `partner.id` |
| estimate_document_id | FK | 원본 견적서 |
| mb_no | int | 협력사 회원번호 |
| status | varchar(30) | 협력사 견적서 상태(초기 `협력사 견적접수`) |
| estimate_price | int | 협력사 견적 합계(저장 시 박제) |
| memo | TEXT | |
| delivery_date | date | 협력사 납기 |
| write_date / modify_date | datetime | |
**UK(estimate_document_id, mb_no)** — 견적서당 협력사 1행. `member`(mb_no→g5_member).

### sp_partner_estimate_item (PEI — 협력사 견적 항목)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long | |
| estimate_item_id | FK | 견적 항목(부품) |
| partner_estimate_document_id | FK | 소속 PED |
| mb_no | int | 협력사 |
| selected_price | TEXT/JSON | **협력사가 입력한 단가/수량/재고 등** |
| status | varchar(30) | |
| memo | TEXT | |
| date_code | varchar(100) | D/C |
| delivery_date | date | 항목 납기 |
| external_synced_at | datetime | 외부 시세 동기화 시각(기본3사) |
| write_date / modify_date | datetime | |
**UK(estimate_item_id, partner_estimate_document_id)**. `member`(mb_no→g5_member).

### g5_member (협력사/회원)
mb_no(PK), mb_id, mb_name, mb_nick, mb_email, mb_hp, mb_tel, **mb_2**(협력사 표시명), **mb_14**(분류), mb_partner_auth, mb_level.

## 2. RFQ 내역 리스트 응답 — `_searchWithPartners`

`CCPagingResult<SpEstimateListDTO>`. (BOM 리스트와 같은 DTO지만 `partnerEstimates[]`가 채워짐.)

문서 필드(견적서): id, itId, **itName ← g5_shop_cart.it_name**, status(sp_estimate_document), expectedDelivery, totalAmount, finalAmount, memo, globalMarginRate, itemCount(sp_estimate_item count), writeDate, mb*(고객 ← g5_member). odReceiptPrice/odStatus(g5_shop_order).

`partnerEstimates[]` = `PartnerEstimateDTO` ← **sp_partner_estimate_document**:
| 필드 | 소스 |
|------|------|
| id | PED.id |
| mbNo | PED.mb_no |
| partnerName | ped.member.mb_name |
| status | PED.status |
| estimatePrice | PED.estimate_price |
| memo | PED.memo |
| deliveryDate | PED.delivery_date |
| writeDate / modifyDate | PED.* |

프론트(`RfqHistory.types.ts`) 대응: `EstimateDoc` + `PartnerEstimate`.

## 3. RFQ 상세 응답 — `partnerEstimateDocuments/{pedId}` (GET)

`CCObjectResult<SpPartnerEstimateDocDetailDTO>`. 프론트 `EstimateDetail`.

문서: id(estimate_document.id), itId, itName(shopItem.it_name), status(**PED.status**), expectedDelivery/totalAmount/finalAmount/memo/**setQuantity/spareQuantity**(estimate_document), partnerName(ped.member.mb_name), mbNo(PED), write/modifyDate, items[], files[].
- setQuantity/spareQuantity는 RFQ 상세의 세트 반영 필요수량 계산용([rfq-detail.md](./rfq-detail.md) §2.5).

`items[]` = `ItemDTO`(estimate_item ⨝ pcb_parts ⨝ partner_estimate_item flat):
| 필드 | 소스 |
|------|------|
| estimateItemId, pcbPartDocId, qty | sp_estimate_item |
| analysisMeta, selectedPrice, orderSelectedPrice, orderConfirmedPrice | JSON 파싱 |
| partName/description/manufacturerName/partsPackaging/size/moq/price/offerName | pcb_parts |
| **partnerEstimateItemId** | PEI.id |
| **partnerSelectedPrice** | PEI.selected_price (협력사 입력값) |
| partnerStatus/partnerMemo/partnerDateCode/partnerDeliveryDate | PEI.* |
| partnerWriteDate/partnerModifyDate | PEI.* |
| partnerFiles | sp_file(ref_type=partner_estimate_item) |

## 4. RFQ 상세 저장 요청 — `partnerEstimateDocuments/{pedId}` (POST)

`SpPartnerEstimateDocUpdateDTO`:
- 문서: `mbNo`(필수), `estimatePrice`, `status`, `memo`, `deliveryDate`.
- `items[]` = `ItemUpdateDTO`: `estimateItemId`(필수·매칭키), `selectedPrice`(JSON text), `status`, `memo`, `dateCode`, `deliveryDate`.
- 저장 매핑: 문서→PED 필드(null 아닌 것만), 각 item→PEI 필드(null 아닌 것만). 상태변경은 `{mbNo,status}`만.

## 5. (참고) 그 외 협력사 DTO

### SpPartnerEstimateItemListDTO ← findPartnerEstimateItemList (PartRfqModal 기존요청 조회)
id, estimateItemId, mbNo, status, memo, selectedPrice(JSON), write/modifyDate, partnerMbId/Name/Nick/Email/Hp(← g5_member).

### SpPartnerEstimateItemDetailDTO ← findPartnerEstimateItemDetail
위 + `files[]`(sp_file ref_type=partner_estimate_item).

### SpPartnerEstimateDocListDTO ← findPartnerEstimateDocList (협력사용 PED 목록 API)
id(PED), estimateDocumentId, itId, itName(shopItem), status(PED), expectedDelivery, totalAmount, finalAmount, memo(PED), globalMarginRate, estimatePrice(PED), partnerDeliveryDate(PED), itemCount(서브쿼리), partnerItemCount(서브쿼리), mbNo, partnerName/Tel/Hp/Email(member), write/modifyDate.

### MemberSummaryDTO (선정 협력사 상세의 member)
mbNo, mbName, mbEmail, mbPartnerAuth, mb2, mb14.

## 6. 검색 파라미터
- `SpEstimateSearchParam`(리스트): itId, status, **partnerMbNo**(hidden, JWT 자동), + 부모 `SearchParam`(q/page/size/sort).
- `SpPartnerEstimateItemSearchParam`(PEI/PED 검색): estimateItemId, partnerEstimateDocumentId, mbNo, status.

## 7. 상태값 · 배지 (`utils/statusStyle.ts`)
정규식 매칭 우선순위(위→아래, 먼저 매칭 적용):
| 패턴 | 색상 |
|------|------|
| 취소/반려/환불 | red |
| ^완료$ / 발주 확정 | emerald |
| 견적완료(협력사 견적완료 포함) | violet |
| 배송 / 입금 | indigo |
| 발주 / 견적요청(협력사 견적요청) / 진행 | blue |
| 견적접수(협력사 견적접수) | sky |
| 준비 | amber |
| (기본) | gray |

- 리스트 상태 옵션(RfqHistory): `협력사 견적요청`/`견적완료`/`발주 확정`/`배송 중`/`완료`/`취소`.
- RFQ 상세 상태 옵션(RfqDetail): `협력사 견적접수`/`협력사 견적완료`.
- **주의**: 두 status가 다른 테이블 — 리스트/상세 헤더는 PED.status, BOM 검토 문서 상태는 sp_estimate_document.status.
