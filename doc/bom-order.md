# BOM 발주 (고객 주문 → 협력사 발주)

고객이 주문한 건들의 목록과, 각 주문에 대해 **협력사에 실제 발주를 내는** 상세 화면.
견적 단계(BOM 검토)와 **데이터 트랙이 분리**되어 있다: 고객 견적/확정가는 그대로 두고, 발주용 가격(`order_*`)을 따로 구성한다.

> 관계: [bom-review.md](./bom-review.md)(견적 단계) → 고객 주문 → 본 문서(발주). 견적 비교 패널은 [quote-comparison.md](./quote-comparison.md)와 공유(여기선 `orderMode=true`).
> 전수 문서: 백엔드 [bom-order-backend.md](./bom-order-backend.md) · 데이터/트랙 매핑 [bom-order-data.md](./bom-order-data.md).

## 0. 개념

- **BOM 발주 리스트 = 고객이 주문하면 보이는 주문 내역**(`g5_shop_order` 기반). 상태가 `협력사 견적완료`가 되어 고객이 주문하면 이 리스트에 나타난다.
- 상세 화면의 금액 3종:
  - **주문단가(주문단가 합계)** = **고객이 주문한 가격**. 견적 확정가(`confirmedPrice`) 기반 → 변하지 않는 기준값.
  - **최종합계** = 발주 원가 합계. **견적 비교에서 협력사를 바꾸면 변경**된다(더 싼 협력사로 재선정 가능).
- 즉 **고객이 주문한 뒤에도 더 싸게 줄 협력사가 있으면 재선정**한다. 이때:
  - 고객 견적서(`selected_*` 트랙, `confirmedPrice`)에는 **영향 없음**.
  - 협력사에 **실제 발주를 내기 위한 가격**(`order_*` 트랙)이 따로 구성된다.
- 마지막에 "발주" 버튼으로 협력사별 발주서를 생성한다.

## 1. 라우트

- 리스트: `shop-order`, name `ShopOrderList`, `views/ShopOrderList.vue`, ADMIN (`router/index.ts:48-52`). SideNav 메뉴명 "BOM 발주".
- 상세: `bom-order/:odId/:itId`, name `BomOrder`, `views/BomOrder.vue`, ADMIN (`:54-58`).

## 2. 주문 내역 리스트 — ShopOrderList.vue

- 조회: `GET /api/g5ShopOrders/_search?page=&size=&q=&odStatus=` → `G5ShopOrder[]`(주문). **page는 0-base**(`currentPage-1`, :73).
- 검색: 주문자명/회원ID(`q`), 상태(`odStatus`). 상태 옵션: 주문/입금/준비/배송/완료/취소.
- 컬럼: 주문번호(odId) / 주문자(odName·odHp·odEmail) / 상태(odStatus) / 결제방법(odSettleCase) / 주문금액(odCartPrice) / 입금액(odReceiptPrice) / 배송비(odSendCost) / 배송정보(odDeliveryCompany·odInvoice) / 견적서 / 주문일시(odTime).
- "상세보기"(itId 있을 때) → `BomOrder`(odId, itId). itId 없으면 '-'.

## 3. 발주 상세 — BomOrder.vue

`BomReview.vue`와 거의 같은 구조(헤더·뷰 3종·부품 추가·협력사 견적요청·RFQ·견적 비교 탭·협력사 해제 모달)이나 **발주 트랙**으로 동작한다. 차이점 중심:

### 3.1 조회 (fetchItem)
- 동일 API `GET /api/spEstimates/byItId/{itId}`. `ordered = estimate.ordered`(주문 존재).
- 항목 매핑 시 **발주 트랙 필드 보존**(:649-652): `orderPartnerEstimateItemId`, `orderSelectedPrice`, `orderPartnerEstimateItemDetail`을 원본 그대로. `confirmedPrice`도 보존.

### 3.2 effectiveItems (발주 트랙 파생) — 핵심 :493-505
```
effectiveItems = pcbItemList.map(item =>
  orderPartnerEstimateItemId == null ? item            // 레거시(견적) 그대로 — 편집 가능
  : { ...item,
      selectedPrice: orderSelectedPrice ?? selectedPrice,           // 발주가로 표시
      selectedPartnerEstimateItemDetail: orderPartnerEstimateItemDetail ?? ...,
      // confirmedPrice는 덮지 않음 → 주문단가 합계는 고객 확정값 고정
    })
```
- 발주 트랙이 있는 항목만 발주가로 **읽기 표시**, 레거시 원본은 손대지 않음 → 고객 견적 무영향.
- 표시/합계/발주생성은 `effectiveItems` 기준, 편집(수량 등)은 `pcbItemList`(레거시) 기준.

### 3.3 금액 3종
- `totalAmount`(:508-519) = 선택 항목 **원가 합계**(`getCostPrice(effectiveItem) × qty`). = **최종합계**(finalAmount = totalAmount).
- `orderSaleTotal`(:524-534) = **주문단가 합계** = `confirmedPrice` 있는 항목의 `getCustomerUnitPrice × confirmedPrice.qty`. **고객 확정 판매가 기준**(발주로 안 바뀜).
- `BomOrderPanel mode="purchase"`로 렌더 → 마진/세트수량/운송·관리비 숨김, 주문단가 합계 카드 표시(`orderSaleTotal` prop).

### 3.4 발주 단계 협력사 재선정 (견적 비교 orderMode=true)
- `QuoteComparisonPanel :order-mode="true"`(:955). 선정 저장 시 `orderPartnerEstimateItemId`로 전송(견적 트랙과 분리, quote-comparison.md §4 / frontend §5.1).
- `handleComparisonPartnerSelected`(:717-748): 선정 결과를 **order 트랙에만 기록**(`orderPartnerEstimateItemId`/`orderSelectedPrice`/`orderPartnerEstimateItemDetail`). 레거시 `selectedPrice`/`confirmedPrice` 불변 → 최종합계만 라이브 변동, 주문단가 합계 고정.
- 해제(payload null)면 order 트랙만 클리어 → effectiveItems가 레거시 표시로 복귀.

### 3.5 발주 실행 (handlePurchaseOrder → 발주서 생성)
1. `handlePurchaseOrder`(:258-299): `effectiveItems` 중 협력사 선정된 항목 → 협력사 회사명 조회(`{samplepcb}/api/partner?w=rpl`, mb_2) → **(estimateDocumentId, mbNo) 단위로 그룹핑** → `PurchaseOrderConfirmModal` 오픈.
2. `handleOrderConfirmSubmit`(:301-380): 
   - items = `{estimateItemId, mbNo, selectedPrice(JSON)}[]`.
   - 그룹별 결제정보(paymentTerms/remittedAt)·첨부파일(uploadBomFile) 분리 조립.
   - `POST /api/spPartnerOrders/_batch` body `{items, payments?, files?}` → 협력사별 발주서 생성.
- 저장(`handleSave`, :387-453): order 트랙 있으면 `orderSelectedPartnerEstimateItemId`/`orderSelectedPrice`를 추가 전송(레거시 슬롯 미오염).

## 4. 견적 트랙 vs 발주 트랙 (정리)

| | 견적 트랙(BOM 검토) | 발주 트랙(BOM 발주) |
|--|--------------------|--------------------|
| 선정 FK | `selected_partner_estimate_item_id` | `order_partner_estimate_item_id` |
| 가격 | `selected_price` / `confirmed_price` | `order_selected_price` / `order_confirmed_price` |
| 비교 패널 | `orderMode=false` | `orderMode=true` |
| 의미 | 고객 견적·확정가 | 실제 발주용 가격(재선정 가능) |
| 상호 영향 | — | 발주 재선정이 견적에 영향 없음 |
| 합계 표시 | 최종합계(판매가) | 최종합계(발주원가) + 주문단가 합계(고객 확정) |

## 5. PurchaseOrderConfirmModal.vue (발주서 생성 모달)
- props: `groups: PurchaseOrderGroup[]`(estimateDocumentId/mbNo/partnerName/itemCount), `submitting`.
- 협력사(발주서) 그룹별 입력(키 `estimateDocumentId_mbNo`):
  - **첨부파일**(`fileMap`): 파일 1개 선택/제거.
  - **결제조건**(`paymentTermsMap`, SelectBox): `T/T in Advance` / `NET30 DAYS` / `50% PRE-PAID` (또는 선택 안함).
  - **송금 완료**(`remittedMap`, 체크박스).
- "발주" → `handleSubmit`(:81): 그룹별 `PurchaseOrderGroupSubmit{estimateDocumentId, mbNo, file, paymentTerms, remitted}` 배열 emit → `BomOrder.handleOrderConfirmSubmit`.
- 결제정보/첨부는 **선택 입력**(있을 때만 페이로드에 포함).

## 6. uploadService.ts
- `uploadBomFile(file)`(:41) → `POST {VITE_FILE_SERVER_URL}/api/uploadFileByAnonymous` (FormData serviceType=`bom`). **익명 업로드**(인증 없음). 응답 `BomUploadFileInfo{uploadFileName, originFileName, pathToken, size}`.
- 다운로드 URL: `getBomFileDownloadUrl(pathToken)` = `{FILE_SERVER}/api/host/{pathToken}`.
- 선적용은 `uploadShipmentFile`(serviceType=`bom_shipment`).

## 7. 미해결 / 주의
- **`orderSelectedPartnerEstimateItemId` 키 미스매치**: `BomOrder.handleSave`(:407)가 전송하나 백엔드 `SpEstimateCreateDTO`에 없어 무시됨 — 발주 선정 FK 저장은 `selectPartner`(order 경로)로만. ([bom-order-backend.md](./bom-order-backend.md) §9)
- 발주 status(`발주접수`~) 전이와 `ship_qty`/`shipment_id`(POI)가 채워지는 시점은 **물류/선적** 단계에서 드러남 → 다음 분석 대상.
