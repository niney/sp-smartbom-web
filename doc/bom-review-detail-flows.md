# BOM 검토 상세 페이지 — 시나리오별 End-to-End 흐름

각 시나리오를 "사용자 액션 → 프론트 함수 → API → 백엔드 service → DB 변경 → 응답 → 화면 반영"으로 추적한다.
근거: 프론트 [frontend](./bom-review-detail-frontend.md), 백엔드 [backend](./bom-review-detail-backend.md).

---

## F0. 페이지 진입 / 조회

```
목록(BomReviewList) "상세보기" → router.push({name:'BomReview', params:{itId}})
  → BomReview onMounted (BomReview.vue:735)
     ├─ fetchItem()           GET /api/spEstimates/byItId/{itId}
     │    → SpEstimateService.getDetailByItId
     │        → repo.findDetailByItId (fetch join: items, pcbPart, selectedPartnerEstimateItem+member, shopItem, shopCart+order+member)
     │        → ordered면 fillConfirmedPriceIfNeeded (confirmed_price/order_confirmed_price 백필 후 saveAll)
     │        → mapper.toDetailDTO (itName←shopItem, mb*←shopCart.member, JSON 컬럼 parseJson)
     │    → 프론트: items 매핑(협력사 선정가 치환, pcbPart→parts, meta.qty 복원), checked/rfqChecked 기본값,
     │              문서필드 복원(shippingFee 기본30000 등), savedFinalAmount=finalAmount
     └─ fetchPaymentInfo()    GET /api/spEstimates/_search?page=1&size=1&itId=
          → odReceiptPrice → isPaid 판정(결제 배지/삭제 2단계 확인에 사용)
```
- `ordered`(주문 존재)면 상세 테이블에 참고단가/고객단가 컬럼 노출.

---

## F1. 저장 (handleSave)

```
BomOrderPanel "저장하기" → handleSaveWithComparison
  → (comparison 탭이면 비교 저장모달, 아니면) handleSave (BomReview.vue:361)
     items 매핑: {id, pcbPartDocId(parts.id||_id), qty, selectedPartnerEstimateItemId(detail.id??null),
                  analysisMeta:JSON.stringify, selectedPrice:JSON.stringify, itemMarginRate}
     POST /api/spEstimates  body{itId,itName,itPrice=finalAmount,status,expectedDelivery,
                                  shippingFee,managementFee,totalAmount,finalAmount,memo,
                                  globalMarginRate,setQuantity,spareQuantity,items}
       → SpEstimateService.create (1 트랜잭션)
           1) g5_shop_item upsert      (itId 키)
           2) g5_shop_cart upsert      (1:1)
           3) sp_estimate_document upsert (mapper.updateDocument)
           4) sp_estimate_item upsert  (id 매칭: 갱신/신규/미포함삭제 orphanRemoval)
           5) sp_file 재삽입 (estimate_document)
           6) ensureRequiredPartners   (Digikey6035/UniKeyIC6036/SamplePCB6045 PED+PEI 보장)
       → 응답 SpEstimateDetailDTO
     프론트: estimateId 갱신, 응답 items[].id를 pcbItemList[idx].id에 역매핑,
            savedFinalAmount/savedPrice 갱신, "저장되었습니다" 토스트
```
**주의**: 저장 시점에 필수 협력사 3사의 PEI가 자동 생성됨(견적요청 안 해도 비교탭에 외부 3사가 뜨는 이유).

---

## F2. 상태 변경 (handleStatusChange)

```
상단 상태 SelectBox 변경 → handleStatusChange(newStatus) (BomReview.vue:427)
  estimateId 없으면 "저장 먼저" 차단
  newStatus === '협력사 견적완료' 이면:
     confirm("견적서가 함께 저장됩니다") → handleSave() 먼저 수행
  POST /api/spEstimates/{estimateId}/status  body{status}
     → SpEstimateService.updateStatus
         sp_estimate_document.status 갱신 + g5_shop_item.it24 미러
  프론트: status 갱신, 토스트
```
상태 3단계: `견적접수` → `협력사 견적접수` → `협력사 견적완료`.

---

## F3. 견적서 삭제 (2단계 결제 확인)

```
헤더 "견적서 삭제" → openDeleteEstimate → deleteConfirmStage=1 (ConfirmDialog)
  onDeleteDialogConfirm:
     stage1 && isPaid(odReceiptPrice>0) → stage2 (결제건 강제삭제 경고)
     else → executeDeleteEstimate
  DELETE /api/spItems/{itId}
     → SpItemService.delete
         sp_estimate_document 있으면 → SpEstimateService.delete
             (협력사 발주서+선적 cascade, PEI/PED cleanup, 견적서 첨부, document+items 삭제)
         g5_shop_cart 있으면 → g5_shop_order_data 삭제 → cart 삭제 → 형제 cart 0이면 g5_shop_order 삭제
         g5_shop_item 삭제
  프론트: 토스트 → router.push({name:'BomReviewList'})
```
**백엔드는 결제 가드 없음** — 프론트 2단계 확인이 유일한 안전장치.

---

## F4. 부품 추가 (검색)

```
헤더 "부품 추가" → openPartAdd(mode='add') → PartSearchModal
  검색 → GET /api/pcbParts/_searchMultiSource?searchWord=&searchType=keyword
     → 소스별(samplepcb/digikey/unikeyic) items 평탄화 → SpEstimateItemDTO[] 변환
       (Cut Tape 우선, 첫 price/step으로 selectedPrice, analysisMeta.uuid=randomUUID, isPcb=true)
  "추가" → emit select-item → handlePartSelected (add): rowIdx 부여 후 pcbItemList.push
  → (저장 전까지 서버 미반영) 이후 F1 저장 시 신규 항목으로 insert
```

### F4b. 부품 교체 (swap)
```
행 "변경" → openPartSwap(item,index, mode='swap') → 검색 자동수행(partNumber[0])
  "선택" → handlePartSelected (swap): 대상 항목의 parts/source/partNumber/selectedPrice/pcbPartDocId 교체
```

### F4c. 수동 추가/교체
```
검색 모달 "수동 추가" → openPartManualAdd → PartManualAddModal
  저장 → POST /api/pcbParts/_savePart (PcbPartsSearch, ES 색인)
        → docId 없으면 GET /api/pcbParts/_searchExactMatch 폴백
  → Part/SpEstimateItemDTO 합성(source='manual') → select-item → push 또는 swap
```

---

## F5. 협력사 견적요청 (일괄)

```
헤더 "협력사 견적요청" → PartnerQuoteModal
  열림 → GET {samplepcb}/api/partner?w=rpl (그누보드 세션, 협력사 목록)
  듀얼리스트로 협력사 선택 → "견적요청" → emit submit(partners)
  → handlePartnerQuoteSubmit (BomReview.vue:313)
     estimateId 없으면 차단
     대상 = rfqChecked && id && isPcb && !deleted 인 항목
     batchBody = 협력사 × 항목 카티전곱 [{estimateItemId, mbNo}]
     POST /api/spPartnerEstimates/_batch
        → SpEstimateService.createPartnerOrderBatch → createPartnerEstimateItem 반복
            PED(estimate_document_id, mb_no) upsert + PEI(estimate_item_id, ped_id) upsert (status=DEFAULT)
     프론트: 해당 항목 rfqChecked=false 리셋, 토스트
```
- **RFQ 체크박스는 Found(parts 있음) 항목만 활성**. estimate_item에 `id`가 있어야(=저장된 항목) 요청 가능.

### F5b. 개별 RFQ (PartRfqModal)
```
행 "RFQ" → openPartRfq(item) (item.id 없으면 "저장 먼저" 차단) → PartRfqModal
  열림 → 병렬 [GET {samplepcb}/api/partner] + [GET /api/spEstimates/{item.id}/partnerEstimateItems?page=0&size=100]
        → 이미 요청된 mbNo Set + 견적가 보유 여부
  협력사별 "요청"  → POST /api/spPartnerEstimates/_batch [{estimateItemId, mbNo}]
  협력사별 "요청됨" → POST /api/spPartnerEstimates/_batch/delete [{estimateItemId, mbNo}]
        (견적가 있으면 "견적접수" disabled — 해제 불가)
```

---

## F6. 견적 비교 & 선정 (QuoteComparisonPanel)

```
저장된 견적(estimateId) → 탭 "견적 비교" → QuoteComparisonPanel (watch estimateDocId immediate → fetchData)
  병렬:
   ├ GET /api/spEstimates/{estimateDocId}                       (base = SpEstimateDetailDTO)
   └ GET /api/spPartnerEstimates/estimateDocuments/{id}         (협력사 문서들)
        → SpEstimateService.getEstimateDocDetailForAllPartners
            ensureRequiredPartners → syncExternalSelectedPrices(24h TTL, 외부 시세 갱신)
            → PED별 buildEstimateDocDetail (estimate_item ⨝ pcb_parts ⨝ partner_estimate_item flat)
  프론트:
   - BOM 검토 체크된 항목만(isCheckedItem) 카드화
   - 선정 초기화: selected_partner_estimate_item_id 있으면 그것, 없으면 최저단가 자동추천(recommendedPartners)
   - 카드별 최저가/최단납기 배지(deliveryToDays) + recommendation 문구
   - 초기 선정을 BomReview에 emit('partner-selected') → pcbItemList 가격/협력사 라이브 반영

선정 클릭 → onSelectPartner → selectedPartners 갱신 + 추천 제거 + partner-selected emit (저장 전 미반영)
저장하기 → openSaveModal → confirmSave:
   POST /api/spEstimates/items/_batch/selectPartner  [{estimateItemId, partnerEstimateItemId}]
      → SpEstimateService.selectPartnerEstimateItems (selected_partner_estimate_item 세팅)
   선택 시 POST /api/spEstimates/{id}/status {status:'협력사 견적완료'}
   → emit('saved') → BomReview.onComparisonSaved (협력사 견적완료면 fetchItem+handleSave)
초기화 → resetAllSelections → POST .../selectPartner [{estimateItemId, partnerEstimateItemId:null}] 전체
```

---

## F7. 협력사 선정 해제 (상세 테이블에서)

```
BomDetailTable: 협력사 선정된 항목의 수량/패키지/가격 편집 시도
  → isPartnerLocked → emit('request-partner-release') → BomReview.openPartnerReleaseModal
  모달 선택:
   - "선정 해제"(deselect): POST /api/spEstimates/items/_batch/selectPartner [{estimateItemId, partnerEstimateItemId:null}]
   - "견적 삭제"(delete):  POST /api/spPartnerEstimates/_batch/delete [{estimateItemId, mbNo}]
  → clearPartnerFromItem (savedPrice로 복원, detail/partnerName 제거)
```
**핵심 제약**: 협력사가 선정된 항목은 직접 편집 불가 → 반드시 해제를 거쳐야 함.

---

## 상태/데이터 전이 요약

| 단계 | 트리거 | 주요 DB 변화 |
|------|--------|-------------|
| 견적 생성 | 고객 견적요청(외부) → 목록 노출 | g5_shop_item/cart/sp_estimate_document |
| BOM 검토·저장 | handleSave | sp_estimate_item upsert + 필수협력사 PED/PEI |
| 협력사 견적요청 | _batch | 선택 협력사 PEI 생성 |
| 협력사 견적 도착 | (협력사 화면/외부 시세 sync) | PEI.selected_price 채워짐 |
| 비교·선정 | selectPartner | estimate_item.selected_partner_estimate_item_id |
| 상태 완료 | 협력사 견적완료 | document.status + g5_shop_item.it24 |
| 발주 단계 | (BOM 발주 페이지) | order_partner_estimate_item / order_*_price |
