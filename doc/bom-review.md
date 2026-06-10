# BOM 검토 페이지

견적서(BOM)를 검토하고, 부품을 매칭·편집하며, 협력사 견적을 요청·비교·선정하는 관리자 화면이다.

## 0. 개념 (역할·진입 맥락·업무 흐름)

- **BOM 검토 페이지는 관리자(ADMIN)만 볼 수 있다.** (라우트 `meta.requiredRoles: ['ADMIN']`)
- 목록은 **고객이 견적을 요청하면 쌓이는 견적 요청 리스트**이다. 즉 고객의 견적 요청(상품/장바구니/견적서가 생성된 건)이 관리자에게 검토 대상으로 노출되는 화면이다.
- 관리자는 이 리스트에서 각 요청 건을 열어 BOM(부품표)을 검토하고 협력사 견적을 진행한다.

### 업무 개념 (관리자 관점)

- **BOM 검토 탭**: 관리자가 견적 상세의 부품 리스트를 본다. 부품을 **추가/변경/삭제**할 수 있고, **부품별 개별 마진율** 또는 **전체 마진율**을 줄 수 있다(판매가 산정).
- **견적요청 체크박스 + "협력사 견적요청"**: 체크한 부품들을 **여러 협력사에게 한꺼번에 견적가를 요청**하는 기능(`PartnerQuoteModal`, 협력사×부품 일괄).
- **RFQ**(행의 RFQ 버튼): 위와 비슷하나 **개별 부품 단위**로 협력사에게 견적요청한다(`PartRfqModal`).
- **견적 비교 탭**: 협력사들이 회신한 **RFQ 내역(협력사 견적 응답)을 보고 채워진다.** 협력사 견적이 아직 없으면 비교할 내용도 없다. 여기서 부품별로 협력사를 비교·선정한다.
- **"협력사 견적완료" 상태로 변경** = **고객이 주문(주문접수)을 할 수 있는 상태로 전환**된다고 보면 된다.
- 이후 **고객이 주문하면 그 데이터는 "BOM 발주" 페이지에서 확인**할 수 있다(발주 단계는 해당 페이지 분석 시 다룬다 — 견적과 독립된 `order_*` 트랙).

### 큰 흐름 한눈에

```
고객 견적요청 → [BOM 검토] 부품 정리·마진 설정
              → 협력사 견적요청(일괄) / RFQ(개별)  → 협력사 회신
              → [견적 비교] 부품별 협력사 선정
              → 상태 '협력사 견적완료'  → 고객 주문 가능
              → 고객 주문  → [BOM 발주] (다음 분석 대상)
```

## 1. 화면 구성 (2단계)

| 화면 | 컴포넌트 | 라우트 | 권한 |
|------|----------|--------|------|
| **목록** | `src/views/BomReviewList.vue` | `/bom-review` | ADMIN |
| **상세(검토)** | `src/views/BomReview.vue` | `/bom-review/:itId` | ADMIN |

목록에서 행의 "상세보기" 버튼 → `itId`를 파라미터로 상세 화면(`BomReview`)에 진입한다.
그 외 버튼은 외부/모달로 분기한다:
- **견적서**: 외부 PHP 견적서 팝업 (`{samplepcbUrl}/shop/estimate_form.php?it_id=...`)
- **견적서(v2)**: `EstimatePrintModal` (인쇄용 모달)
- **메일**: `EstimateMailModal`

## 2. 데이터 모델 — itId 1:1 체인

저장 시 백엔드 `SpEstimateService.create()`가 **하나의 트랜잭션**에서 `itId`를 키로 4개 테이블을 upsert 한다.

```
G5ShopItem(상품)
   └─1:1─ G5ShopCart(장바구니)
            └─1:1─ SpEstimateDocument(견적서)
                     └─1:N─ SpEstimateItem(견적항목)
```

- `itId`가 없으면 `System.currentTimeMillis()`로 신규 발번한다.
- 견적항목(`SpEstimateItem`)은 `id` 기준으로 매칭한다:
  - 전달된 `id`가 기존에 있으면 → **업데이트** (협력사 선정 정보 보존)
  - `id`가 없으면 → **신규 insert**
  - 요청에 포함되지 않은 기존 항목 → **삭제**
- BOM 분석 결과는 항목의 `analysisMeta`(JSON 문자열)·`selectedPrice`(JSON 문자열) 컬럼에 직렬화 저장한다.
  프론트는 조회 시 파싱, 저장 시 `JSON.stringify`로 재직렬화한다. (`BomReview.vue` `handleSave`/`fetchItem`)

## 3. 상세 화면 동작 → API 매핑

| 동작 | 프론트 함수 | 백엔드 API | 비고 |
|------|-------------|-----------|------|
| 상세 조회 | `fetchItem` | `GET /api/spEstimates/byItId/{itId}` | `pcbPart`→`parts` 매핑, 협력사 선정가로 가격 치환 |
| 결제 여부 조회 | `fetchPaymentInfo` | `GET /api/spEstimates/_search?itId=` | `odReceiptPrice`로 결제 단계 판정 |
| 저장 | `handleSave` | `POST /api/spEstimates` | 전체 upsert + 필수 협력사 보장 |
| 상태 변경 | `handleStatusChange` | `POST /api/spEstimates/{id}/status` | `G5ShopItem.it24`에도 동기화 |
| 견적서 삭제 | `executeDeleteEstimate` | `DELETE /api/spItems/{itId}` | sp_* 연관 + 장바구니/주문까지 일괄 삭제 |
| 협력사 견적요청 | `handlePartnerQuoteSubmit` | `POST /api/spPartnerEstimates/_batch` | 선택 항목 × 협력사 카티전 곱 |
| 협력사 선정/해제 | `confirmPartnerRelease` | `POST /api/spEstimates/items/_batch/selectPartner` | 선정 해제 시 `partnerEstimateItemId: null` |
| 협력사 견적 삭제 | `confirmPartnerRelease` | `POST /api/spPartnerEstimates/_batch/delete` | |

관련 백엔드: `SpEstimateResource`, `SpItemResource`, `SpEstimateService`.

## 4. 상태 흐름 (3단계)

```
견적접수 → 협력사 견적접수 → 협력사 견적완료
```

- 상태 옵션은 `BomReview.vue`의 `statusOptions`에 정의.
- 상태 변경 시 견적서(`SpEstimateDocument.status`)와 상품(`G5ShopItem.it24`)이 함께 갱신된다(`updateStatus`).
- "협력사 견적완료"로 전환 시 견적서를 먼저 저장한 뒤 상태를 변경한다.

## 5. 협력사 견적 규칙 (백엔드 핵심)

- **필수 협력사 3곳 하드코딩** (`REQUIRED_PARTNER_MB_NOS`):
  - Digikey = `6035`
  - UniKeyIC = `6036`
  - SamplePCB = `6045`
- 저장(`create`)할 때마다 `ensureRequiredPartners()`가 이 3곳의 PED(협력사 견적서)·PEI(협력사 견적항목)를 자동 생성/보장한다.
- Digikey/UniKeyIC/SamplePCB 항목은 외부 시세 API로 자동 동기화한다(`syncExternalSelectedPrices`).
  - 24시간 TTL 캐시(`EXTERNAL_SYNC_TTL_MILLIS`) — 그 안에 동기화한 항목은 외부 호출/업데이트를 스킵.
  - 외부 호출 실패는 응답을 막지 않고 기존 값으로 응답한다.
- **견적 비교 탭**(`QuoteComparisonPanel`)에서 항목별로 협력사 가격을 비교·선정 → `SpEstimateItem.selected_partner_estimate_item_id` 세팅.

## 6. 상세 화면 레이아웃

상세 화면(`BomReview.vue`)은 **상단 요약 패널 + 본문 테이블 + 탭** 구조다.

```
[헤더] 견적명 · 고객 · 상태 셀렉트 · 액션버튼(협력사 견적요청/부품추가/원본/뷰전환/삭제)
[BomOrderPanel] Customer | Analysis | Margin | Estimate(비용입력+저장)
[탭] BOM 검토 | 견적 비교   (견적서 저장된 경우에만 노출)
[본문] viewMode = 기본(듀얼) | 확장 | 상세   ← 각 뷰는 원본 패널(옵션) + 결과 테이블
```

### 6.1 상단 패널 `BomOrderPanel`

4개 구획(견적 모드 기준):

| 구획 | 내용 |
|------|------|
| **Customer** | 고객명·이메일·연락처 (`customerInfo`, `getDetailByItId` 응답의 `mbName/mbEmail/mbHp/mbTel`) |
| **Analysis** | Total / Matched(%) / Unmatched 카운트 — **클릭 시 매칭 필터 토글** |
| **Margin** | 선택 항목 기준 원가·마진액·마진율 요약 (`calculateMarginSummary`) |
| **Estimate** | 합계·예상납기·세트수량·예비수량·운송료·전체마진율·관리비 입력 + 최종합계 + **저장하기** |

저장하기 버튼 → 상위 `handleSaveWithComparison`(견적 비교 탭이면 비교 저장 모달, 아니면 `handleSave`).
`hasUnsavedComparison`이면 최종합계가 주황색 "저장 전" 표시.

### 6.2 본문 테이블 — 상세 뷰 컬럼 (`BomDetailTable`)

기본 viewMode는 `detail`. 행은 `pcbItemList`(=견적 항목)이며 `deleted`·매칭 필터로 `v-show` 제어.

| 컬럼 | 설명 |
|------|------|
| ☑ | 금액 계산 선택(`checked`). PCB 항목만 활성 |
| LINE / DESIGNATOR | 행 번호 / 부품 지정자(`referencePrefix` 또는 `number[0]`) |
| QTY | 주문 수량. 편집 시 BOM 필요수량 미달이면 확인 후 `analysisMeta.qty` 조정 |
| MPN / MANUFACTURER | 매칭된 부품명·제조사 (`analysisMeta.parts`) |
| SUPPLIER | 선정 협력사명(`member.mb2`) > 라이브 선정명(`partnerName`) > 부품 출처(`serviceType`) |
| PKG | 패키지 셀렉트(Cut Tape 우선 정렬). 선택 시 단가 단계 재계산 |
| MOQ / 공급가 | 최소수량 / 원가 단가(`getCostPrice`). 협력사 가격이면 teal, 미저장이면 amber 표시 |
| 마진율 / 판매가 | 인라인 편집 가능(아래 가격 모델) |
| 소계 | 판매단가 × 수량 |
| 참고단가 / 고객단가 | **발주(ordered) 상태에서만** 노출 (`confirmedPrice` 기반) |
| MATCH | Found / Not Found 배지 |
| ☑(RFQ) | 협력사 견적요청 선택(`rfqChecked`). **Found 항목만 가능** |
| 액션 | RFQ / 변경(부품 교체) / 삭제 |

### 6.3 가격 모델 (`priceService`)

**판매단가 우선순위** (`getSalePrice`):

```
priceOverride(직접 입력 단가) > itemMarginRate(개별 마진율) > globalMarginRate(전체 마진율) > 원가
```

- `priceOverride`와 `itemMarginRate`는 상호 배타 — 하나를 적용하면 다른 하나를 클리어(`applyPriceOverride`/`applyItemMarginRate`).
- 원가(`getCostPrice`) = `selectedPrice.unitPrice`. 협력사 선정 시 협력사 단가로 치환됨.
- **세트수량/예비수량 반영(수량 박제)**: 세트/예비수량 입력 확정(blur/Enter) 시 `applySetQuantities`가 행 수량(`selectedPrice.qty`)을 필요수량 = `BOM수량 × (세트+예비)`로 **일괄 재설정(양방향 추종)** + 가격구간 재계산(`updateItemQty`) + toast 안내. 수량이 단일 진실이므로 소계/합계/마진은 단순 `판매가 × 수량`. 협력사 확정 항목은 회신 수량 유지. 행 수량 수동 축소(재고 부족 등)는 허용하며, 필요수량 미달 행은 QTY 아래 rose "조립 가능 N/M세트" 표시(M = 세트+예비, 협력사 확정 항목이면 "협력사 재요청 검토" 병기). 저장된 문서 로드 시에는 수량을 건드리지 않음 — 세트수량을 다시 입력하는 순간에만 반영.
- **최종금액** = 선택 항목 소계 합계(`totalAmount`) + 운송료 + 관리비.
- **발주 단계 고객단가**(`getCustomerUnitPrice`): 매입 확정단가(`confirmedPrice`)에 마진을 얹어 산출 — 견적 단계와 별개 트랙.

### 6.4 협력사 잠금 (중요)

협력사가 **선정된** 항목(`selectedPartnerEstimateItemDetail` 존재)은 수량/패키지/가격을 바로 수정할 수 없다.
편집을 시도하면 `isPartnerLocked`가 `request-partner-release` 이벤트를 올려 **협력사 선정 해제 모달**을 띄운다(선정 해제 / 견적 삭제 중 택1, §3의 selectPartner / partner delete API).

## 7. 뷰/필터 옵션

- **뷰 모드**: `기본`(원본+결과 듀얼 패널) / `확장` / `상세` — 쿠키에 저장(`bom_view_mode`).
- **원본 보기**: BOM 원본 행(`analysisMeta.originRowValues`)이 있을 때 좌측 원본 패널을 토글, 드래그 리사이즈 가능(`useResizePanel`). 원본↔결과 스크롤·행 높이 동기화(`useScrollSync`).
- **매칭 필터**: `전체` / `매칭` / `미매칭` — PCB 부품 매칭 여부 기준(쿠키 `bom_match_filter`).
- **선택 상태 2종 분리**: `analysisMeta.checked`(금액 계산 대상) / `analysisMeta.rfqChecked`(협력사 견적요청 대상).

## 8. 부품 편집 모달

| 모달 | 용도 |
|------|------|
| `PartSearchModal` | 부품 검색 추가/교체 |
| `PartManualAddModal` | 부품 수동 입력 추가/교체 |
| `PartnerQuoteModal` | 협력사 일괄 견적요청 (선택 항목 × 협력사) |
| `PartRfqModal` | 개별 부품 RFQ |

## 9. API 데이터 명세 (DB 테이블 · 응답 필드)

### 9.1 관련 DB 테이블

| 테이블 | 역할 | PK / 주요 UK·FK |
|--------|------|----------------|
| `sp_estimate_document` | 견적서(헤더) | PK `id` / `it_id` → g5_shop_item·g5_shop_cart |
| `sp_estimate_item` | 견적 항목(부품 행) | PK `id` / FK `estimate_document_id`, `pcb_part_doc_id`→pcb_parts.doc_id |
| `sp_partner_estimate_document` | 협력사 견적서 | PK `id` / UK(`estimate_document_id`,`mb_no`) |
| `sp_partner_estimate_item` | 협력사 견적 항목 | PK `id` / UK(`estimate_item_id`,`partner_estimate_document_id`) |
| `g5_shop_item` | (그누보드) 상품 | PK `it_id` / `it_name`, `it24`(상태 미러) |
| `g5_shop_cart` | (그누보드) 장바구니 | `it_id`, `mb_id`, `od_id` |
| `g5_shop_order` | (그누보드) 주문 | `od_receipt_price`, `od_receipt_time`, `od_status` |
| `g5_member` | 회원(고객·협력사 공용) | `mb_no`, `mb_id`, `mb_name`, `mb_email`, `mb_hp`, `mb_tel`, `mb_2` |
| `pcb_parts` | 부품 마스터 | `doc_id` |
| `sp_file` | 첨부파일 | `ref_type`+`ref_id` 다형 참조 |

### 9.2 핵심 엔티티 컬럼

**`sp_estimate_document`** (견적서)
`id`, `it_id`, `status`, `expected_delivery`, `shipping_fee`, `management_fee`, `total_amount`, `final_amount`, `memo`(TEXT), `global_margin_rate`, `set_quantity`, `spare_quantity`, `write_date`, `modify_date`
→ 항목은 `items`(1:N, cascade ALL + orphanRemoval), 협력사 견적서는 `partnerEstimateDocuments`(1:N).

**`sp_estimate_item`** (견적 항목)
`id`, `estimate_document_id`(FK), `pcb_part_doc_id`(FK), `qty`, `analysis_meta`(TEXT/JSON), `selected_price`(TEXT/JSON), `selected_partner_estimate_item_id`(FK·견적 선정), `order_partner_estimate_item_id`(FK·발주 선정), `order_selected_price`(JSON), `order_confirmed_price`(JSON), `confirmed_price`(JSON), `item_margin_rate`, `write_date`, `modify_date`
→ 견적/발주 두 트랙이 FK·가격 컬럼으로 분리됨.

**`sp_partner_estimate_document`** (협력사 견적서)
`id`, `estimate_document_id`(FK), `mb_no`, `status`, `estimate_price`, `memo`, `delivery_date`, `write_date`, `modify_date`

**`sp_partner_estimate_item`** (협력사 견적 항목)
`id`, `estimate_item_id`(FK), `partner_estimate_document_id`(FK), `mb_no`, `selected_price`(JSON), `status`, `memo`, `date_code`, `delivery_date`, `external_synced_at`(외부 시세 동기화 시각), `write_date`, `modify_date`

### 9.3 리스트 API — `GET /api/spEstimates/_search`

응답 타입: `CCPagingResult<SpEstimateListDTO>` (페이징: `totalCount`/`currentPage`/`size`/`offset`).
QueryDSL 조인: `sp_estimate_document` LEFT JOIN `g5_shop_cart`(on it_id) → `g5_shop_order`, `g5_member`, 그리고 `sp_estimate_item` 서브쿼리 count.

| 응답 필드 | 소스 테이블.컬럼 |
|-----------|-----------------|
| `id` | sp_estimate_document.id |
| `itId` | sp_estimate_document.it_id |
| **`itName`** | **g5_shop_cart.it_name** |
| `status` | sp_estimate_document.status |
| `expectedDelivery` | sp_estimate_document.expected_delivery |
| `totalAmount` / `finalAmount` | sp_estimate_document.total_amount / final_amount |
| `memo` / `globalMarginRate` | sp_estimate_document.memo / global_margin_rate |
| `itemCount` | count(sp_estimate_item where estimate_document_id=doc.id) |
| `writeDate` / `modifyDate` | sp_estimate_document.write_date / modify_date |
| `odReceiptPrice` | g5_shop_order.od_receipt_price (0=미결제, NULL=주문없음) |
| `odReceiptTime` / `odStatus` | g5_shop_order.od_receipt_time / od_status |
| `mbId` / `mbName` / `mbEmail` / `mbHp` / `mbTel` | g5_member.* (장바구니 소유 고객) |
| `partnerEstimates` / `partnerOrders` | **이 API에선 미채움** — `_searchWithPartners` / `_searchWithPartnerOrders` 전용 |

> 프론트(`BomReviewList.vue`)의 결제 배지: `odReceiptPrice == null` → "견적", `== 0` → "주문", `> 0` → "입금".

### 9.4 상세 API — `GET /api/spEstimates/byItId/{itId}`

응답 타입: `CCObjectResult<SpEstimateDetailDTO>`.
엔티티 그래프를 fetch join 후 매퍼(`SpEstimateMapper`)로 변환. JSON 문자열 컬럼(`analysis_meta`, `selected_price`, `confirmed_price`, `order_*_price`)은 **객체로 파싱(`parseJson`)되어** 반환.

**문서 레벨** (`SpEstimateDetailDTO` ← `sp_estimate_document`):
`id`, `itId`, `status`, `expectedDelivery`, `shippingFee`, `managementFee`, `totalAmount`, `finalAmount`, `memo`, `globalMarginRate`, `setQuantity`, `spareQuantity`, `writeDate`, `modifyDate`, `ordered`(=장바구니에 주문 존재 여부 파생)
- **`itName` ← `g5_shop_item.it_name`** (리스트와 소스 테이블이 다름)
- `mbName`/`mbEmail`/`mbTel`/`mbHp` ← `g5_shop_cart.member`(=`g5_member`)
- `files` ← `sp_file`(ref_type=`estimate_document`)

**항목 레벨** (`items[]` = `EstimateItemDTO` ← `sp_estimate_item`):
| 응답 필드 | 소스 |
|-----------|------|
| `id`, `pcbPartDocId`, `qty` | sp_estimate_item.* |
| `analysisMeta`, `selectedPrice`, `confirmedPrice`, `orderSelectedPrice`, `orderConfirmedPrice` | 동명 TEXT 컬럼 → JSON 파싱 |
| `itemMarginRate` | sp_estimate_item.item_margin_rate |
| `selectedPartnerEstimateItemId` | selected_partner_estimate_item_id |
| `selectedPartnerEstimateItemDetail` | `sp_partner_estimate_item`(선정 항목) + `g5_member`(협력사) |
| `orderPartnerEstimateItemId` / `orderPartnerEstimateItemDetail` | order_partner_estimate_item_id 기반 |
| `pcbPart` | `pcb_parts`(+ prices/images/specs 하위) |

**선정 협력사 상세** (`selectedPartnerEstimateItemDetail` = `SelectedPartnerEstimateItemDTO` ← `sp_partner_estimate_item`):
`id`, `mbNo`, `selectedPrice`(JSON), `status`, `memo`, `dateCode`, `deliveryDate`, `writeDate`, `modifyDate`, `member`(=`MemberSummaryDTO`: 협력사 `mbNo`/`mbName`/`mb2`).
→ 상세 화면 SUPPLIER 컬럼은 이 `member.mb2`를 우선 사용(§6.2).

## 미해결 / 추가 분석 필요

- `analysisMeta`·`originRowValues`(BOM 분석 결과)가 **어디서 어떻게 생성되는지**(업로드·매칭 단계)는 이 페이지 범위 밖. → 별도 분석 대상.
- 견적 비교 탭(`QuoteComparisonPanel`)의 비교·선정 상세 로직. → 별도 분석 대상.
