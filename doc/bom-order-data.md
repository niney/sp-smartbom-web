# BOM 발주 — 데이터 레퍼런스 & 트랙 매핑

발주 테이블·DTO 매핑과 **견적 트랙 ↔ 발주 트랙**의 모든 분기점. 로직은 [bom-order-backend.md](./bom-order-backend.md), 프론트는 [bom-order.md](./bom-order.md).

## 1. 발주 테이블

### sp_partner_order_document (POD — 협력사 발주서)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long | |
| estimate_document_id | FK | 원본 견적서 |
| mb_no | int | 협력사 |
| status | varchar(30) | 기본 `발주접수` |
| order_price | int | **POI selected_price 합산(unitPrice×qty)** |
| memo | TEXT | |
| delivery_date | date | |
| payment_terms | varchar(50) | 결제조건(T/T in Advance 등) |
| remitted_at | datetime | 송금 완료 일시(NULL=미송금) |
| write_date / modify_date | datetime | |
**UK(estimate_document_id, mb_no)** — 견적서당 협력사 발주서 1건. member(mb_no→g5_member).

### sp_partner_order_item (POI — 발주 항목)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long | |
| estimate_item_id | FK | 견적 항목(부품) |
| partner_order_document_id | FK | 소속 POD |
| mb_no | int | 협력사 |
| selected_price | TEXT/JSON | **발주 단가**(발주 시 전송된 가격) |
| status | varchar(30) | 기본 `발주접수` |
| memo / date_code / delivery_date | | |
| **shipment_id** | Long | 선적 연결(물류 단계) |
| **ship_qty** | int | 선적 수량 |
| write_date / modify_date | datetime | |
**UK(estimate_item_id, partner_order_document_id)**.

> 발주 테이블은 견적 테이블(`sp_partner_estimate_*`)과 **완전 별개**다. 동일 부품이라도 PED/PEI(견적)와 POD/POI(발주)가 따로 존재한다.

## 2. 견적 트랙 ↔ 발주 트랙 매핑 (sp_estimate_item 내)

`sp_estimate_item` 한 행이 두 트랙을 병렬 보관:

| | 견적 트랙 | 발주 트랙 |
|--|----------|----------|
| 선정 FK | `selected_partner_estimate_item_id` → PEI | `order_partner_estimate_item_id` → PEI |
| 가격(JSON) | `selected_price`, `confirmed_price` | `order_selected_price`, `order_confirmed_price` |
| 의미 | 고객 견적·확정가 | 발주용(재선정 가능) |
| 쓰는 곳 | BOM 검토(`orderMode=false`) | BOM 발주(`orderMode=true`) |

- **발주 선정**(`selectPartner`의 order 경로)은 `order_partner_estimate_item_id` + `order_selected_price`(선택 시점 PEI가 박제)만 갱신 → 견적 `selected_*`/`confirmed_price` **불변** → 고객 견적 무영향.
- 발주 실행(`spPartnerOrders/_batch`)은 위 트랙과 또 별개로 **POD/POI 테이블에 발주서를 새로 생성**(estimate_item의 order_* 를 직접 참조하지 않고, 프론트가 보낸 selectedPrice를 POI에 저장).

## 3. 금액 3종 (프론트 BomOrder)

| 금액 | 산식 | 소스 | 변동성 |
|------|------|------|--------|
| **최종합계**(=totalAmount/finalAmount) | Σ `getCostPrice(effectiveItem) × qty` (선택 항목) | 발주 트랙 가격(`order_selected_price`) 반영된 effectiveItems | 발주 협력사 재선정 시 변동 |
| **주문단가 합계**(orderSaleTotal) | Σ `getCustomerUnitPrice(item) × confirmedPrice.qty` | `confirmed_price`(고객 확정가) | 고정(발주로 안 바뀜) |
| **발주서 order_price**(백엔드) | Σ POI `selected_price.unitPrice × qty` | 발주 시 POI에 저장된 가격 | 발주서별 |

- effectiveItems(`BomOrder.vue:493`): `order_partner_estimate_item_id` 있는 항목만 `order_selected_price`로 표시(읽기), `confirmed_price`는 안 덮음 → 주문단가 합계 고정.

## 4. 발주 생성 요청 — `spPartnerOrders/_batch`

`SpPartnerOrderBatchCreateDTO`:
- `items[]` = `SpPartnerOrderItemCreateDTO`: `estimateItemId`(필수), `mbNo`(필수), `selectedPrice`(JSON), `status`, `memo`, `dateCode`, `deliveryDate`.
- `payments[]` = `PartnerOrderDocPaymentDTO`: `estimateDocumentId`(필수), `mbNo`(필수), `paymentTerms`, `remittedAt`.
- `files[]` = `PartnerOrderDocFileGroupDTO`: `estimateDocumentId`(필수), `mbNo`(필수), `files[]`(`SpFileUploadDTO`).

프론트(`BomOrder.handleOrderConfirmSubmit`)가 보내는 구조: items(estimateItemId/mbNo/selectedPrice) + payments(paymentTerms/remittedAt 있을 때만) + files(업로드 후 pathToken 등).

## 5. 발주 상세 응답 — `SpPartnerOrderDetailDTO` (발주내역 화면용)

문서: estimateDocumentId, itId, itName(shopItem), estimateStatus, id(POD), mbNo, partnerName(member), status(POD), **orderPrice**, memo, deliveryDate, write/modifyDate, items[].
`items[]` = `ItemDTO`(estimate_item ⨝ pcb_parts ⨝ partner_order_item LEFT):
- estimate_item: estimateItemId, pcbPartDocId, qty, analysisMeta, selectedPrice(JSON)
- pcb_parts: partName/description/manufacturerName/partsPackaging/size/offerName
- partner_order_item(null=미발주): orderItemId, orderSelectedPrice(JSON), orderStatus, orderMemo, orderDateCode, orderDeliveryDate, order write/modify.

## 6. 주문 리스트 응답 — `G5ShopOrderListDTO`

odId, mbId, odName/odEmail/odTel/odHp, odStatus, odSettleCase, odCartPrice, odReceiptPrice, odCancelPrice, odRefundPrice, odSendCost, odDeliveryCompany, odInvoice, odInvoiceTime, odTime, **itId(=cart[0].it_id)**, member*(memberNo/Name/Nick/Email/Tel/Hp). 검색 파라미터: `odStatus`/`mbId`/`caId`/`q`/`field`.

## 7. 파일 업로드 (uploadService)
- `uploadBomFile(file)` → `POST {VITE_FILE_SERVER_URL}/api/uploadFileByAnonymous` (FormData: serviceType=`bom`, files). 익명 업로드(인증 헤더 없음).
- 응답 `BomUploadFileInfo{uploadFileName, originFileName, pathToken, size}` → 발주 생성 files 페이로드로 사용.
- 다운로드: `{FILE_SERVER}/api/host/{pathToken}`. (선적은 serviceType=`bom_shipment`)

## 8. End-to-end 흐름 요약

```
고객 주문(g5_shop_order) → ShopOrderList(g5ShopOrders/_search) → 상세보기
  → BomOrder (spEstimates/byItId, ordered=true)
     [표시] 최종합계=발주원가(effectiveItems) / 주문단가 합계=고객 확정가(고정)
  → 견적 비교 탭(orderMode=true) 협력사 재선정
     → selectPartner(orderPartnerEstimateItemId) → estimate_item.order_*  (견적 selected_* 불변)
  → "발주" → 협력사별 그룹핑 → PurchaseOrderConfirmModal(결제조건/송금/첨부)
     → 첨부 업로드(serviceType=bom) → spPartnerOrders/_batch
        → POD upsert + POI upsert(selected_price) + 결제정보 + 첨부 + order_price 계산
  → (다음) POI.shipment_id/ship_qty 로 물류/선적 단계 연결
```

## 9. 미해결
- `orderSelectedPartnerEstimateItemId` 프론트→백엔드 키 미스매치(backend §9).
- 발주 status 전이(`발주접수`→…)와 `ship_qty`/`shipment_id` 채워지는 시점은 물류/선적 분석에서.
