# BOM 검토 상세 페이지 — 데이터 레퍼런스 (테이블 · 컬럼 · DTO 필드)

엔티티 컬럼과 API 응답 필드의 소스 매핑 레퍼런스. 로직은 [backend](./bom-review-detail-backend.md), 흐름은 [flows](./bom-review-detail-flows.md).

## 1. DB 테이블 전체 컬럼

### 1.1 sp_estimate_document (견적서 헤더) — `SpEstimateDocument`
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long IDENTITY | |
| it_id | varchar(20) NOT NULL | g5_shop_item/g5_shop_cart 조인키 |
| status | varchar(30) | 견적접수/협력사 견적접수/협력사 견적완료 |
| expected_delivery | varchar(100) | |
| shipping_fee / management_fee | int | 배송비/관리비 |
| total_amount / final_amount | int | |
| memo | TEXT | |
| global_margin_rate | int | 전체 마진율(%) |
| set_quantity / spare_quantity | int | 세트/예비 수량 |
| write_date / modify_date | datetime | |

연관: `items`(1:N sp_estimate_item, cascade ALL+orphanRemoval, OrderBy id ASC), `partnerEstimateDocuments`(1:N), `shopItem`/`shopCart`(it_id, read-only).

### 1.2 sp_estimate_item (견적 항목 = BOM 행) — `SpEstimateItem`
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long IDENTITY | |
| estimate_document_id | FK NOT NULL | |
| pcb_part_doc_id | varchar(20) NOT NULL | → pcb_parts.doc_id (read-only join `pcbPart`) |
| qty | int | |
| analysis_meta | TEXT/JSON | BOM 분석 메타(originRowValues, parts, checked 등) |
| selected_price | TEXT/JSON | 선택 가격 |
| selected_partner_estimate_item_id | FK | **견적 선정** 협력사 PEI |
| order_partner_estimate_item_id | FK | **발주 선정** 협력사 PEI |
| order_selected_price | TEXT/JSON | 발주 선택 시점 박제가 |
| order_confirmed_price | TEXT/JSON | 발주 확정가 |
| confirmed_price | TEXT/JSON | 견적 확정가 |
| item_margin_rate | int | 항목별 마진율 |
| write_date / modify_date | datetime NOT NULL | |

연관: `partnerEstimateItems`(1:N, cascade ALL+orphan).

### 1.3 sp_partner_estimate_document (협력사 견적서) — `SpPartnerEstimateDocument`
`id`(PK), `estimate_document_id`(FK), `mb_no`, `status`(varchar30), `estimate_price`(int), `memo`(TEXT), `delivery_date`, `write_date`, `modify_date`. **UK(estimate_document_id, mb_no)**. mb_no로 g5_member 조인(`member`).

### 1.4 sp_partner_estimate_item (협력사 견적 항목) — `SpPartnerEstimateItem`
`id`(PK), `estimate_item_id`(FK), `partner_estimate_document_id`(FK), `mb_no`, `selected_price`(TEXT/JSON), `status`(varchar30), `memo`(TEXT), `date_code`(varchar100), `delivery_date`, `external_synced_at`(외부 시세 동기화 시각), `write_date`, `modify_date`. **UK(estimate_item_id, partner_estimate_document_id)**. mb_no로 g5_member 조인.

### 1.5 g5_shop_item (그누보드 상품) — `G5ShopItem`
`it_id`(PK varchar20), `it_name`, `it_price`(int), `it_stock_qty`, `ca_id`, `it_member_name/tel/mail`, `it_eta`, `it_time`/`it_update_time`, **`it_24`(상태 미러 — updateStatus가 기록)**, + it_1~it_50 등 그누보드 표준 50+ 컬럼.

### 1.6 g5_shop_cart (장바구니) — `G5ShopCart`
`ct_id`(PK IDENTITY), `od_id`(FK NOT NULL), `mb_id`, `it_id`, `it_name`, `ct_qty`, `ct_price`, `ct_status` 등. shopOrder(od_id)/shopItem(it_id)/member(mb_id) 조인.

### 1.7 g5_shop_order (주문) — `G5ShopOrder`
`od_id`(PK long), `mb_id`, **`od_receipt_price`(int — 입금액, 0=미결제)**, `od_receipt_time`, **`od_status`**, `od_name/email/tel/hp`, 배송지(od_addr*), od_1~od_17 등. carts(1:N).

### 1.8 g5_member (회원 — 고객·협력사 공용) — `G5Member`
`mb_no`(PK IDENTITY), `mb_id`(unique), `mb_name`, `mb_email`, `mb_hp`, `mb_tel`, `mb_level`(권한 — 10=관리자), `mb_partner_auth`, **`mb_2`(협력사 표시명)**, **`mb_14`(분류)**, mb_1~mb_17, 계좌 정보 등.

### 1.9 pcb_parts (부품 마스터) — `PcbParts`
`doc_id`로 sp_estimate_item이 참조. partName/description/manufacturerName/partsPackaging/moq/price/offerName/serviceType/카테고리 + prices/images/specs 하위 테이블. (상세 컬럼은 PcbPartDTO 참조)

### 1.10 sp_file (첨부파일) — `SpFile`
`id`(PK), `ref_type`(varchar50)+`ref_id`(다형 참조, INDEX), `upload_file_name`, `origin_file_name`, `path_token`(varchar500), `size`, `file_type`, `uploaded_by`, `write_date`. ref_type 값: `estimate_document`, `partner_estimate_item`, `partner_order_document`.

---

## 2. 리스트 API 응답 — `GET /api/spEstimates/_search`

응답 `CCPagingResult<SpEstimateListDTO>`. 쿼리 `findEstimateList`(QueryDSL). 조인: sp_estimate_document ⨝ g5_shop_cart ⨝ g5_shop_order ⨝ g5_member + sp_estimate_item count.

| 응답 필드 | 소스 |
|-----------|------|
| id | sp_estimate_document.id |
| itId | sp_estimate_document.it_id |
| **itName** | **g5_shop_cart.it_name** |
| status / expectedDelivery / totalAmount / finalAmount / memo / globalMarginRate | sp_estimate_document.* |
| itemCount | count(sp_estimate_item) |
| writeDate / modifyDate | sp_estimate_document.* |
| odReceiptPrice / odReceiptTime / odStatus | g5_shop_order.* (결제) |
| mbId / mbName / mbEmail / mbHp / mbTel | g5_member.* (고객) |
| partnerEstimates / partnerOrders | **_search에선 null** (Partners/Orders 전용 API에서만) |

결제 배지: `odReceiptPrice==null`→견적 / `==0`→주문 / `>0`→입금.

---

## 3. 상세 API 응답 — `GET /api/spEstimates/byItId/{itId}`

응답 `CCObjectResult<SpEstimateDetailDTO>`. 매퍼 `SpEstimateMapper.toDetailDTO`. JSON 컬럼은 `parseJson`으로 객체화.

### 문서 레벨 (← sp_estimate_document)
id, itId, status, expectedDelivery, shippingFee, managementFee, totalAmount, finalAmount, memo, globalMarginRate, setQuantity, spareQuantity, writeDate, modifyDate, `ordered`(파생).
- **itName ← g5_shop_item.it_name** (리스트와 소스 다름!)
- mbName/mbEmail/mbTel/mbHp ← g5_shop_cart.member(g5_member)
- files ← sp_file(ref_type=estimate_document)

### 항목 레벨 (items[] = EstimateItemDTO ← sp_estimate_item)
| 필드 | 소스 |
|------|------|
| id, pcbPartDocId, qty | sp_estimate_item.* |
| analysisMeta, selectedPrice, confirmedPrice, orderSelectedPrice, orderConfirmedPrice | 동명 TEXT → JSON 파싱 |
| itemMarginRate | item_margin_rate |
| selectedPartnerEstimateItemId / Detail | selected_partner_estimate_item (+ g5_member) |
| orderPartnerEstimateItemId / Detail | order_partner_estimate_item |
| pcbPart | pcb_parts (+prices/images/specs) |

### 선정 협력사 상세 (SelectedPartnerEstimateItemDTO ← sp_partner_estimate_item)
id, mbNo, selectedPrice(JSON), status, memo, dateCode, deliveryDate, writeDate, modifyDate, `member`(MemberSummaryDTO: mbNo/mbName/mb2). → 상세 SUPPLIER 컬럼이 `member.mb2` 우선 사용.

---

## 4. 비교탭 협력사 API — `GET /api/spPartnerEstimates/estimateDocuments/{id}`

응답 `CCObjectResult<List<SpPartnerEstimateDocDetailDTO>>` (협력사별 1개). 쿼리 `findDetailItemsForPartner` = estimate_item ⨝ pcb_parts ⨝ partner_estimate_item(pedId) flat.

문서: id, itId, itName, status, expectedDelivery, totalAmount, finalAmount, memo, partnerName, mbNo, write/modifyDate, items[], files[].

ItemDTO 핵심(프론트 비교 카드가 사용):
| 필드 | 소스 |
|------|------|
| estimateItemId, pcbPartDocId, qty | sp_estimate_item |
| analysisMeta, selectedPrice, orderSelectedPrice, orderConfirmedPrice | JSON 파싱 |
| partName/description/manufacturerName/partsPackaging/size/moq/price/offerName | pcb_parts |
| **partnerEstimateItemId** | sp_partner_estimate_item.id |
| **partnerSelectedPrice** | PEI.selected_price (JSON) — 비교 단가 |
| partnerStatus/partnerMemo/partnerDateCode/partnerDeliveryDate | PEI.* |
| partnerFiles | sp_file(ref_type=partner_estimate_item) |

---

## 5. 요청 DTO

### POST /api/spEstimates — `SpEstimateCreateDTO`
문서: itId, itName(필수), itPrice, itStockQty, caId, statusType, status, expectedDelivery, shippingFee, managementFee, totalAmount, finalAmount, memo, globalMarginRate, setQuantity, spareQuantity, files[].
items[] = EstimateItemDTO extends SpEstimateItemBaseDTO(id, pcbPartDocId, qty, selectedPartnerEstimateItemId, orderPartnerEstimateItemId) + analysisMeta(JSON text), selectedPrice(JSON text), orderSelectedPrice(null이면 보존), itemMarginRate.

### POST /api/spPartnerEstimates/_batch — `SpPartnerEstimateItemCreateDTO[]`
estimateItemId, mbNo(필수), selectedPrice?, status?, memo?.

### POST /api/spPartnerEstimates/_batch/delete — `SpPartnerEstimateItemDeleteKeyDTO[]`
{estimateItemId, mbNo}.

### POST /api/spEstimates/items/_batch/selectPartner — `SpEstimatePartnerSelectionDTO[]`
estimateItemId(필수), partnerEstimateItemId?(견적 선정), orderPartnerEstimateItemId?(발주). **둘 다 지정 시 전체 거부**. 둘 다 null이면 선정 해제.

### POST /api/spEstimates/{id}/status
body `{status: string}`.

---

## 6. JSON 컬럼 구조 (프론트 타입 기준)

### selectedPrice / partnerSelectedPrice (`SelectedPrice`)
`{pkg, breakQuantity, unitPrice, qty, moq, stock}`.

### analysisMeta (`AnalysisMeta`) — 주요 키
`isPcb`, `parts`(Part: prices[] 포함), `originRowValues[]`, `referencePrefix`, `number[]`, `partNumber[]`, `partNumberCandidate[]`, `rowIdx`, `uuid`, `source`(samplepcb/digikey/manual), `checked`, `rfqChecked`, `deleted`, `qty`, `priceOverride{unitPrice,appliedAt}`, `partnerName`.

### Part.prices[] (`Price`)
`{distributor, moq, pkg, sku, stock, updatedDate, priceSteps:[{breakQuantity, unitPrice}]}`.

---

## 7. 필수 협력사 (하드코딩)
| mbNo | 협력사 | 외부 시세 동기화 |
|------|--------|-----------------|
| 6035 | Digikey | ✅ external.digikey |
| 6036 | UniKeyIC | ✅ external.unikeyic |
| 6045 | SamplePCB | ✅ pcb_parts(serviceType=SAMPLEPCB) |

`REQUIRED_PARTNER_MB_NOS`(SpEstimateService:87). 저장·비교탭 진입 시 PED/PEI 자동 생성, 24h TTL로 외부 시세 갱신.
