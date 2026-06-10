# BOM 검토 상세 페이지 — 프론트엔드 전수 분석

진입점: `src/views/BomReview.vue` (라우트 `bom-review/:itId`, name `BomReview`, `meta.requiredRoles: ['ADMIN']` — `src/router/index.ts:36-40`).
백엔드 API 매핑·시나리오는 [bom-review-detail-backend.md](./bom-review-detail-backend.md) / [bom-review-detail-flows.md](./bom-review-detail-flows.md) 참고.

## 0. 의존성 그래프

```
BomReview.vue
├─ components/bom
│  ├─ BomOrderPanel.vue          상단 요약/입력 패널
│  ├─ BomOriginTable.vue         기본/확장/상세 뷰 좌측 원본 패널
│  ├─ BomResultTable.vue         기본 뷰 우측 매칭결과 (행 확장 → BomItemDetail)
│  │  └─ BomItemDetail.vue       확장 행 부품 상세(이미지/가격단계)
│  ├─ BomExpandedTable.vue       확장 뷰 테이블
│  ├─ BomDetailTable.vue         상세 뷰 테이블(기본 viewMode)
│  ├─ PartSearchModal.vue        부품 검색 추가/교체
│  ├─ PartManualAddModal.vue     부품 수동 입력 추가/교체
│  ├─ PartnerQuoteModal.vue      협력사 일괄 견적요청 (듀얼 리스트)
│  └─ PartRfqModal.vue           개별 부품 RFQ (협력사별 요청/해제)
├─ components/rfq
│  └─ QuoteComparisonPanel.vue   견적 비교 탭
│     └─ QuoteItemCardList.vue   협력사 비교 카드/테이블
├─ components/ui
│  ├─ SelectBox.vue  NumberInput.vue  ConfirmDialog.vue  ToastMessage.vue
├─ composables
│  ├─ useResizePanel.ts  useScrollSync.ts  useToast.ts  useCurrentUser.ts
├─ services
│  ├─ priceService.ts  fetchService.ts  cookieService.ts  authService.ts  deliveryService.ts
└─ types
   ├─ bom.ts  auth.ts  views/RfqHistory.types.ts(QuoteComparisonPanel 전용)
```

환경변수: `VITE_SEARCH_SERVER_URL`(백엔드 API base), `VITE_SAMPLEPCB_URL`(그누보드 PHP — 협력사 목록/이미지/로그인) — `BomReview.vue:28-29`.

---

## 1. BomReview.vue (진입점)

### 1.1 라우트 파라미터 · 핵심 상태
- `itId = route.params.itId`(:31). 견적 식별자. 모든 API 키.
- `estimateId`(:33) — 저장/조회로 채워지는 견적서 PK. 협력사 요청·상태변경·비교탭 노출 게이트.
- `pcbItemList: SpEstimateItemDTO[]`(:35) — 화면 핵심 데이터(견적 항목 = BOM 행).
- `status`(:38) + `statusOptions`(:39-43): `견적접수` / `협력사 견적접수` / `협력사 견적완료`.
- `customerInfo`(:46) — 고객 표시(mbName/mbEmail/mbTel/mbHp).
- 뷰 상태(쿠키 영속): `showOriginPanel`(`bom_show_origin`), `viewMode`(`bom_view_mode`, 기본 `detail`), `matchFilter`(`bom_match_filter`) — :47-53. `watch`로 변경 시 즉시 `setCookie`.

### 1.2 선택/필터 파생
- `passesMatchFilter(item)`(:55-60): `all`이면 통과 / 비PCB 통과 / `matched`=`parts` 있음 / `unmatched`=없음.
- `filteredCount`(:62) — 삭제 안 됨 + 필터 통과 개수.
- Analysis 카운트: `pcbItemCount`/`matchedCount`/`unmatchedCount`/`matchedPercent`(:79-84).
- `selectedRows`(:87-93) — `analysisMeta.checked && !deleted`인 index Set (금액 계산 대상).
- `rfqSelectedRows`(:119-125) — `analysisMeta.rfqChecked && !deleted` (협력사 견적요청 대상).
- `deletedCount`(:95).

### 1.3 행 조작 함수
- `toggleSelect`(:99) / `toggleSelectAll`(:106-116) — checked 토글. all은 "PCB+미삭제+필터통과" 대상 전체 일괄.
- `toggleRfqSelect`(:127) / `toggleRfqSelectAll`(:132-144) — rfqChecked. 단 **`parts` 있는(Found) 항목만** 대상.
- `deleteRow`(:146-149) — `deleted=true` + `checked=false` (소프트 삭제).
- `restoreAll`(:151-153) — 전 항목 `deleted=false`.

### 1.4 견적서 삭제 (2단계 결제 확인)
- `fetchPaymentInfo`(:161-172): `GET /api/spEstimates/_search?page=1&size=1&itId=` → `odReceiptPrice`. `isPaid = odReceiptPrice>0`(:159).
- `deleteConfirmStage: 0|1|2`(:157). `openDeleteEstimate`→stage 1. `onDeleteDialogConfirm`(:199): stage1 && isPaid → stage2(결제건 강제삭제 경고), 아니면 실행.
- 다이얼로그 문구/라벨은 stage에 따라 computed(:174-187).
- `executeDeleteEstimate`(:207-226): `DELETE /api/spItems/{itId}` → 성공 시 토스트 + `router.push({name:'BomReviewList'})`.

### 1.5 부품 추가/교체 모달 제어
- 검색 모달: `partSearchOpen`/`partSearchMode('add'|'swap')`/`partSwapTarget`(:229-231). `openPartAdd`(:233)/`openPartSwap`(:239).
- 수동 모달: `openPartManualAdd`(:250) — 검색 모달의 mode/target을 인계받아 검색 모달 닫고 수동 모달 오픈.
- `handlePartSelected`(:277-295): add면 push, swap이면 대상 항목의 `parts/source/partNumber/partNumberCandidate/selectedPrice/pcbPartDocId` 교체.
- `handleManualPartAdded`(:257-275): 동일 로직(swap/add). add 시 `rowIdx` 부여 후 push.

### 1.6 협력사 견적요청 (일괄)
- `partnerQuoteOpen`(:298). `handlePartnerQuoteSubmit(partners)`(:313-354):
  - estimateId 없으면 차단(저장 먼저). `rfqChecked && id && isPcb && !deleted`인 항목 수집(:319).
  - **협력사 × 항목 카티전 곱**으로 `batchBody: {estimateItemId, mbNo}[]` 생성(:327-334).
  - `POST /api/spPartnerEstimates/_batch` → 성공 시 해당 항목 `rfqChecked=false` 리셋, 토스트.

### 1.7 개별 RFQ
- `openPartRfq`(:304-311): `item.id` 없으면 "저장 먼저" 차단. `partRfqTarget` 세팅 후 `PartRfqModal` 오픈.

### 1.8 저장 (handleSave)
`handleSave(): Promise<boolean>`(:361-424):
- `pcbItemList`를 서버 DTO로 매핑(:365-373): `{id, pcbPartDocId(parts.id||parts._id||''), qty, selectedPartnerEstimateItemId(detail?.id ?? null), analysisMeta(JSON.stringify), selectedPrice(JSON.stringify), itemMarginRate}`.
- `POST /api/spEstimates`에 문서 필드(itId/itName/itPrice=finalAmount/status/expectedDelivery/shippingFee/managementFee/totalAmount/finalAmount/memo/globalMarginRate/setQuantity/spareQuantity/items)와 함께 전송(:375-394).
- 성공: `estimateId` 갱신, 응답 items의 `id`를 `pcbItemList[idx].id`에 역매핑(:400-404), `savedFinalAmount`·각 항목 `savedPrice` 갱신.

### 1.9 상태 변경
`handleStatusChange(newStatus)`(:427-457):
- estimateId 없으면 차단.
- `협력사 견적완료`로 변경 시 **`confirm()` 후 `handleSave()` 먼저 수행**(:434-438).
- `POST /api/spEstimates/{estimateId}/status` → 성공 시 `status` 갱신.

### 1.10 금액 계산 (priceService 사용)
- `totalAmount`: `selectedRows`에 든, `selectedPrice` 있는 항목만 → `Σ getSalePrice × selectedPrice.qty` (수량이 단일 진실 — 세트수량은 `applySetQuantities`가 수량 자체에 반영).
- `finalAmount`(:471) = totalAmount + shippingFee + managementFee.
- `marginSummary`(:475) = `calculateMarginSummary(...)`.
- `savedFinalAmount`/`hasUnsavedChanges`(:479-482) — 저장 전 변경 표시.

### 1.11 견적 비교 탭
- `showComparisonTab = !!estimateId`(:628). `activeTab: 'bom'|'comparison'`(:629) — `?tab=comparison` 쿼리로 초기화.
- `handleSaveWithComparison`(:632-638): comparison 탭이면 `comparisonPanelRef.openSaveModal()`, 아니면 `handleSave`.
- `onComparisonSaved(status)`(:640-647): `협력사 견적완료`면 `fetchItem(true)` 재조회 후 `handleSave` + status 세팅.
- `handleComparisonPartnerSelected(payload)`(:649-674): 비교탭 선정 결과를 `pcbItemList`에 라이브 반영(`selectedPrice`·`selectedPartnerEstimateItemDetail`·`partnerName`). payload null이면 전 항목 협력사 해제(`clearPartnerFromItem`).
- `watch(activeTab)`(:731-733): bom 탭 복귀 시 `fetchItem(true)` 재동기화.

### 1.12 협력사 해제 모달
- `openPartnerReleaseModal`(:689) — `BomDetailTable`의 `request-partner-release`로 트리거.
- `confirmPartnerRelease`(:695-729): mode `deselect`면 `POST /api/spEstimates/items/_batch/selectPartner` payload `[{estimateItemId, partnerEstimateItemId:null}]`; mode `delete`면 `POST /api/spPartnerEstimates/_batch/delete` payload `[{estimateItemId, mbNo}]`. 성공 시 `clearPartnerFromItem`.

### 1.13 조회 (fetchItem) — 응답 → 화면 매핑 (중요)
`fetchItem(silent=false)`(:536-625): `GET /api/spEstimates/byItId/{itId}` → `estimate`:
- `estimateId`/`itName` 세팅.
- items 매핑(:547-586):
  - `meta = item.analysisMeta`(객체, 서버가 파싱해 내려줌).
  - **협력사 선정가 치환**(:552-556): `selectedPartnerEstimateItemDetail.selectedPrice` 있으면 `price`를 그것으로, `meta.partnerName=detail.partnerName`.
  - `meta.qty` 복원(:559-561): null이면 `item.qty`.
  - **`pcbPart → parts` 매핑**(:564-571): `{...item.pcbPart, id: pcbPart.docId||pcbPartDocId}`. `pcbPart.prices` 없으면 기존 `meta.parts.prices` 보존.
  - 반환 객체에 `savedPrice = item.selectedPrice`(서버 원본가, 전송 안 함)·`itemMarginRate`·`selectedPartnerEstimateItemDetail`·날짜 포함.
- 기본 체크 보정(:588-595): `checked === undefined`면 `isPcb===true`로, `rfqChecked === undefined`면 false.
- 문서 필드 복원(:598-615): status/customerInfo/shippingFee(기본 30000)/managementFee(기본 25000)/expectedDelivery(기본 '2주')/memo/globalMarginRate/setQuantity/spareQuantity.
- finally(:621-624): loading off, `savedFinalAmount = finalAmount`.
- `onMounted`(:735-738): `fetchItem()` + `fetchPaymentInfo()`.

### 1.14 템플릿 구조 핵심 분기
- 로딩 → "로딩 중", `pcbItemList.length>0`이면 본문, else "데이터가 없습니다"(:837-1075).
- 헤더 액션(:768-834): 협력사견적요청 / 부품추가 / 원본보기(hasOriginData일 때만) / 뷰전환(기본·확장·상세) / 견적서 삭제.
- 탭(:864-881) showComparisonTab일 때. comparison이면 `QuoteComparisonPanel`(:884-891).
- 본문 뷰 3종(:912-1070): basic(원본+`BomResultTable` 듀얼), expanded(원본+`BomExpandedTable`), detail(원본+`BomDetailTable`). 원본 패널·리사이즈 핸들은 `isOriginVisible`일 때.
- 매칭 필터 결과 0건 안내(:896-909).
- 모달들(:1077-1108) + ToastMessage + ConfirmDialog(삭제) + 협력사 해제 모달(:1122-1188).

---

## 2. 본문 테이블 컴포넌트

### 2.1 BomResultTable.vue (기본 뷰 우측)
- props: pcbItemList, expandedRows, selectedRows, rfqSelectedRows, setRowRef/setExpandRef(스크롤 동기화용), matchFilter.
- 컬럼: ☑선택 / 펼침화살표 / LINE / DESIGNATOR / QTY / MPN·MANUFACTURER / MATCH(Found·Not Found) / ☑RFQ.
- `isAllSelected`/`isAllRfqSelected`(:39-63) — 헤더 전체선택 상태. RFQ는 parts 있는 것만 분모.
- 행 클릭 → `toggle-row`(확장). 확장 행(:174-207)에 `BomItemDetail` + RFQ/변경 버튼.
- RFQ 체크박스 `:disabled="!parts"`(Found만)(:166).

### 2.2 BomItemDetail.vue (확장 행 상세)
- 이미지 URL(:24-31): samplepcb + size(AXIAL/DIP)면 `{samplepcbUrl}/img/pcb/{size}.jpg`, 아니면 `parts.photoUrl`.
- 패키지 SelectBox + NumberInput(수량) → `applyPackageSelection`/`updateItemQty` 후 `item-changed`(:48-69).
- 패키지 선택 빈값이면 `selectedPrice=null`(:50-54).
- 단계별 가격 표 — `isActiveRange`로 현재 선택 구간 강조(:154).

### 2.3 BomExpandedTable.vue (확장 뷰)
- 컬럼: ☑ / IMG / MPN·MANUFACTURER·SUPPLIER(+datasheet 링크) / DESCRIPTION / INFO(단가·합계·MOQ·재고) / QTY / UNIT PRICE(가격구간 최대 5줄) / QUANTITY(패키지 SelectBox+수량) / ☑RFQ / OPERATION(RFQ·변경·삭제).
- `getImageUrl`(:18-25), `getVisiblePriceSteps`(최대 5, :105-113), `getVisiblePrice`(선택 pkg 기준).
- 패키지/수량 변경 → `applyPackageSelection`/`updateItemQty` + `item-changed`(:125-141). **협력사 잠금 검사 없음**(BomDetailTable과 차이).

### 2.4 BomDetailTable.vue (상세 뷰 — 기본 viewMode)
- 가장 기능이 많은 테이블. 컬럼: ☑ / LINE / DESIGNATOR / QTY / MPN / MANUFACTURER / SUPPLIER / PKG / MOQ / 공급가 / 마진율 / 판매가 / 소계 / (참고단가·고객단가는 `ordered`일 때) / MATCH / ☑RFQ / 액션.
- **협력사 잠금**(`isPartnerLocked`, :148-154): `selectedPartnerEstimateItemDetail` 있으면 `request-partner-release` emit 후 편집 차단. `handleQtyUpdate`/`handlePkgSelect`가 호출(:157,177).
- 수량 편집(:156-174): BOM 필요수량(`bomQty*(set+spare)`) 미달 시 `confirm`으로 `analysisMeta.qty` 자동 하향 후 `updateItemQty`.
- 마진율 인라인 편집(:199-212 `confirmMarginEdit` → `applyItemMarginRate`), 판매가 인라인 편집(:188-197 `confirmPriceEdit` → `applyPriceOverride`). 되돌리기 버튼(:214-224).
- SUPPLIER 라벨 우선순위(:142-145): `detail.member.mb2` > `detail.partnerName` > `parts.serviceType`.
- 공급가 셀(:380-391): 협력사 가격이면 색상 구분, `savedPrice.unitPrice !== detail.selectedPrice.unitPrice`면 "협력사 가격 (미저장)" amber.

### 2.5 BomOriginTable.vue (원본 패널)
- `originColumns`(BomReview에서 최대 열수 계산, :499-506)만큼 COL n 헤더. 셀 = `analysisMeta.originRowValues[col]`(:30-32).
- 행 클릭 → `toggle-row`. 확장 행은 높이 맞춤용 빈 행(스크롤 동기화).

---

## 3. 상단 패널 — BomOrderPanel.vue
- props: 카운트(pcbItemCount/matched/unmatched/matchedPercent), orderSummary, totalAmount, finalAmount, marginSummary, customerInfo, hasUnsavedComparison, mode('estimate'|'purchase'), matchFilter. `mode` 기본 estimate(BOM검토). purchase면 Margin/세트·예비/운송·관리비/마진 컬럼 숨김.
- 4구획: Customer / Analysis(카운트 버튼 클릭 → `toggleMatchFilter`, 같은 값 재클릭 시 all로 해제, :37-39) / Margin(원가·마진액·마진율, 색상 `getMarginColorClass`) / Estimate.
- Estimate 입력(:184-291): 합계(read), 예상납기(text), 세트수량(`handleSetQuantityInput` min1 floor, **@change** — 확정 시 BomReview.applySetQuantities로 행 수량 일괄 박제), 예비수량(min0 floor, @change), 운송료, 전체마진율(빈값 undefined), 관리비. 각 입력 `update:*` emit.
- 최종합계 카드(:297-320) — hasUnsavedComparison이면 amber "저장 전". 저장하기 버튼 → `save` emit.
- 메모 접이식(:354-396) — `update:memo`.

---

## 4. 모달 컴포넌트

### 4.1 PartSearchModal.vue (부품 검색 추가/교체)
- 열릴 때(:31-48): swap이면 `query=currentItem.partNumber[0]`로 자동 검색. add면 빈값.
- `search()`(:54-133): `GET {searchServerUrl}/api/pcbParts/_searchMultiSource?searchWord=&searchType=keyword`.
  - 응답 `data`가 배열이면 samplepcb 단일소스, 객체면 소스별 `items` 평탄화(`{part, source}`)(:68-82).
  - 각 후보를 `SpEstimateItemDTO`로 변환(:85-123): Cut Tape 우선 정렬, 첫 price/step으로 `selectedPrice` 구성, `analysisMeta.uuid=crypto.randomUUID()`, swap이면 현재 항목의 referenceValue/rowIdx/value 승계.
- 패키지 SelectBox per row(:167-189). add는 "추가", swap은 "선택" 버튼 → `select-item` + `close`.
- "수동 추가/교체" 버튼 → `manual-add` emit(상위가 수동 모달 전환).
- 가격 상세 팝오버(:411-443).

### 4.2 PartManualAddModal.vue (수동 입력)
- 폼: partName*/manufacturer*/pkg/description/qty*/unitPrice*/moq/stock/datasheetUrl/photoUrl/memo. `canSave`(:38-43).
- swap이면 `prefillFromCurrent`(:60-75)로 현재 항목 값 채움.
- `handleSave`(:102-225): `POST {searchServerUrl}/api/pcbParts/_savePart`(payload `PcbPartsSearch` + prices 1단계). 응답 docId 없으면 `_searchExactMatch`로 폴백 조회(:85-100, 152-158). docId 확보 후 `Part`/`SpEstimateItemDTO` 합성 → `select-item`+`close`. serviceType 'samplepcb', source 'manual'.

### 4.3 PartnerQuoteModal.vue (일괄 견적요청 듀얼리스트)
- 열릴 때 `fetchPartners`(:28-45): `GET {samplepcbUrl}/api/partner?w=rpl` (credentials include — 그누보드 세션). 응답 `Partner[]`.
- 좌(availablePartners=전체−선택) / 우(selectedPartners). 단/다중/전체 이동 버튼(:80-99), 더블클릭 add/remove(:68-78).
- BOM 선택 상태 배너: `isAllItemSelected`(totalItemCount===selectedItemCount)(:12).
- 견적요청 버튼 → `submit(selectedPartners)` emit → 상위 `handlePartnerQuoteSubmit`.

### 4.4 PartRfqModal.vue (개별 부품 RFQ)
- 열릴 때 병렬 `fetchPartners`(samplepcb) + `fetchExistingRfqs`(:50-71): `GET /api/spEstimates/{item.id}/partnerEstimateItems?page=0&size=100` → 이미 요청된 mbNo Set + `selectedPrice` 보유 여부 Map.
- 행별 버튼 상태(:220-265): 견적가 있으면 "견적접수"(disabled), 요청만 됨이면 "요청됨"(클릭→해제), 미요청이면 "요청".
- `handlePartnerRfq`(:84-117): `POST /api/spPartnerEstimates/_batch` `[{estimateItemId, mbNo}]`.
- `handlePartnerRfqCancel`(:119-151): `POST /api/spPartnerEstimates/_batch/delete` `[{estimateItemId, mbNo}]`.

---

## 5. 견적 비교 (QuoteComparisonPanel + QuoteItemCardList)

### 5.1 QuoteComparisonPanel.vue
- props: estimateDocId, searchServerUrl, orderMode?(BOM검토에선 미사용=false). `watch(estimateDocId, immediate)`로 `fetchData`(:362).
- `fetchData`(:83-230): 병렬
  - `GET /api/spEstimates/{estimateDocId}` (base) + `GET /api/spPartnerEstimates/estimateDocuments/{estimateDocId}` (협력사 문서들).
  - **BOM 검토에서 체크된 항목만**(`isCheckedItem`, :67-74: deleted 제외, checked false 제외, undefined면 isPcb일 때만 포함) 카드화.
  - 선정 초기화(:103-131): 이미 `selectedPartnerEstimateItemId` 있으면 그걸, 없으면 **최저 unitPrice 협력사 자동 추천**(`recommendedPartners`).
  - 카드별 협력사 행 생성(:134-209): `isLowestPrice`/`isShortestDelivery` 계산(가격 전부 동일하거나 납기 동일하면 배지 없음), `recommendation` 문구 생성.
  - 초기 선정을 BomReview에 emit(`partner-selected`)(:211-224).
- `onSelectPartner`(:232-242): 선택 → `selectedPartners` 갱신, 추천에서 제거, `partner-selected` emit.
- `resetAllSelections`(:244-288): `confirm` 후 `POST .../selectPartner` payload `{estimateItemId, partnerEstimateItemId|orderPartnerEstimateItemId: null}` 전체. 성공 시 맵 초기화 + `partner-selected(null)`.
- 저장: `openSaveModal`(:294, defineExpose) → `confirmSave`(:303-358): `POST .../selectPartner` 선정 일괄 저장, 선택 시 `POST .../status`로 `협력사 견적완료`. 끝에 `saved(status)` emit.
- `usesOrderTrack`/`resolveSelectedPartnerId`/`resolveSelectedPrice`(:58-65): orderMode일 때 order 트랙 분기(BOM검토에선 항상 레거시 selected* 트랙).
- 외부 공급사 배지 매핑 `EXTERNAL_MB_NO`: 6035 digikey / 6036 unikeyic / 6045 samplepcb(:77-81).

### 5.2 QuoteItemCardList.vue
- 카드별 협력사 비교 테이블: 선정 라디오 / 공급처명(+외부 배지) / 공급가능(재고) / 수량 / 단가 / 총액 / 납기 / D/C / 납기일 / 배지(최단납기·최저가).
- `cardStatus`(:56-61): disabled(docId 없음) / no-partner / selected / pending.
- 추천 선정은 점선 amber 라디오 + "추천" 칩(:168-185). `unitPrice==null`이면 선택 불가.
- `formatDelivery`(:73-80) — 날짜면 D-day→주/개월, 텍스트면 그대로.

---

## 6. composables

### 6.1 useScrollSync.ts
- `expandedRows` Set 관리 + 원본/결과 패널 **스크롤 top 동기화**(`syncScroll`, :40-48, 재귀 방지 플래그) + **행 높이 동기화**(`syncRowHeights`, :50-86: 양쪽 행 offsetHeight max로 맞춤).
- `toggleRow`(:88-95) → expand 토글 후 `nextTick(syncRowHeights)`.
- row/expand ref 수집기(`setOriginRowRef` 등) — 테이블에서 `:ref`로 등록.

### 6.2 useResizePanel.ts
- 원본 패널 `originWidthPercent`(기본 42, min18 max80) 드래그 리사이즈. pointer 이벤트 window 등록/해제, 드래그 중 body userSelect/cursor 변경(:40-50). unmount 시 리스너 정리.

### 6.3 useToast.ts
- 전역 단일 `toast` ref + `showToast(message, type)` 3초 자동 해제. `ToastMessage.vue`가 렌더.

### 6.4 useCurrentUser.ts
- JWT(sessionStorage 토큰) payload 디코드(:7-16) → `UserInfo`. `member_type`/`mb_level`로 `deriveRole`(:44-53). `role` computed(기본 GENERAL). `logout`은 그누보드 logout.php 이동.

---

## 7. services

### 7.1 priceService.ts (가격/마진 전 로직)
- `getPriceOptions`(:14-23): Cut Tape(CT) 우선 정렬.
- `findMatchingPriceStep`/`findStepInSelectedPkg`(:39-74): 수량≥breakQuantity인 최대 구간 매칭.
- `updateItemQty`(:79-96): 수량 변경 시 선택 pkg 우선으로 단가 재계산하여 `selectedPrice` 갱신.
- `applyPackageSelection`(:101-112): pkg 변경 시 첫 step/MOQ로 selectedPrice 구성.
- `getCostPrice`=selectedPrice.unitPrice. `getSalePrice`(:155-167): **priceOverride > itemMarginRate > globalMarginRate > 원가**.
- `getCustomerUnitPrice`(:173-181): 발주 단계 — `confirmedPrice.unitPrice` 기준에 마진.
- `getMarginRate`(:186-191): (sale-cost)/cost*100.
- `applyPriceOverride`(:196): override 설정 + itemMarginRate 클리어. `applyItemMarginRate`(:204): 반대.
- 세트 관련: `getQuantityMultiplier=(set??1)+(spare??0)`만 유지(필요수량 계산 공유 — BomReview.applySetQuantities · BomDetailTable 미달 표시 · rfqQty). `getSetAware*`/`getEffectiveQty` 파생 계산 계열은 수량 박제 전환으로 제거. `calculateMarginSummary`(선택 항목, 단순 단가×수량 합산).

### 7.2 fetchService.ts (authFetch)
- `ensureAuth()`로 토큰 획득 → `Authorization: Bearer` 부착. 401이면 토큰 클리어 후 1회 재시도, 또 401이면 `redirectToLogin()`(영영 resolve 안 되는 Promise 반환)(:10-21).

### 7.3 authService.ts
- 토큰 sessionStorage 저장(`smartbom_token`/`_expiry`, 30초 버퍼)(:25-37). 만료 시 자동 클리어.
- `fetchToken`: `GET {samplepcbUrl}/api/login`(credentials include) → JWT. `ensureAuth`(:62-76): 저장분 있으면 사용, 없으면 단일 in-flight Promise로 fetch, 실패면 그누보드 login.php 리다이렉트.

### 7.4 cookieService.ts
- `getCookie`/`setCookie`(기본 max-age 1년, SameSite=Lax). 뷰 상태 영속에 사용.

### 7.5 deliveryService.ts
- `deliveryToDays`(:3-15): `YYYY-MM-DD`면 D-day, "N일/주/개월"이면 일수 환산. 비교탭 최단납기 판정에 사용.

---

## 8. ui 컴포넌트
- **SelectBox.vue**: 커스텀 드롭다운(Teleport to body, 위/아래 자동 flip, autoWidth 측정, 외부클릭/스크롤/resize 시 닫기·재배치). `update:modelValue` emit.
- **NumberInput.vue**: −/입력/+ 스피너. `onBlur`에서 min/max clamp 후 `update:modelValue`+`change`. 빈 문자열 허용(입력 중).
- **ConfirmDialog.vue**: 제목/메시지(whitespace-pre-line)/확인·취소. `variant='danger'`면 빨강. `submitting`이면 비활성+"처리 중...".
- **ToastMessage.vue**: 전역 toast 렌더(success/error 색상, 상단 중앙, fade transition).

---

## 9. 미해결 / 주의
- `BomExpandedTable`은 BomDetailTable과 달리 **협력사 잠금 검사가 없어**, 확장 뷰에서 수량/패키지 변경 시 선정 보호가 적용되지 않음(잠재 불일치). → 확인 필요.
- `QuoteComparisonPanel`은 `views/RfqHistory.types.ts` 타입에 의존(BaseEstimateDetail 등) — 해당 타입 파일은 본 분석 범위에서 본문만 참조, 별도 정독 미완.
- 협력사 목록·이미지·로그인은 별도 그누보드(PHP, `VITE_SAMPLEPCB_URL`) 의존 — 백엔드(`samplepcb_xpse`)와 다른 시스템.
