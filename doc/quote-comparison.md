# 견적 비교 탭 (협력사 선정 → 고객 주문 가능)

관리자가 협력사들의 회신 견적을 부품별로 비교하고 협력사를 **선정**한 뒤, 상태를 `협력사 견적완료`로 바꿔 **고객이 주문할 수 있는 상태**로 만드는 단계.
상세 코드는 [bom-review-detail-frontend.md](./bom-review-detail-frontend.md) §5, end-to-end는 [bom-review-detail-flows.md](./bom-review-detail-flows.md) F6 참고. 본 문서는 진입 경로·추천 기준·상태 전이 흐름을 통합한다.

## 1. 견적 비교 탭 진입 경로 (3가지)

견적 비교 탭은 항상 **BomReview.vue(상세 페이지)의 탭**으로 열린다. 진입 동선은 셋:

| # | 경로 | 코드 |
|---|------|------|
| 1 | **BOM 검토 > 상세보기** → 상세 진입 후 "견적 비교" 탭 클릭 | `BomReviewList.vue:322` → `BomReview` / 탭 전환 `BomReview.vue:864-880` |
| 2 | **RFQ 내역 > 상세보기**(그룹 헤더 클릭) → 상세 진입 후 탭 클릭 | `RfqHistory.vue:110` `goToBomReview` → `BomReview` |
| 3 | **RFQ 내역 > 비교 버튼** → 비교 탭으로 바로 진입 | `RfqHistory.vue:114` `goToComparison` → `BomReview` `query.tab='comparison'` |

- 경로 3은 쿼리로 바로 비교 탭을 연다: `BomReview.vue:629` `activeTab = route.query.tab === 'comparison' ? 'comparison' : 'bom'`.
- 탭 노출 조건: `showComparisonTab = !!estimateId`(저장된 견적만). `BomReview.vue:628`.

## 2. 비교 탭 데이터 로드

`QuoteComparisonPanel`(`watch(estimateDocId, immediate)` → `fetchData`, frontend §5.1). 병렬:
- `GET /api/spEstimates/{estimateDocId}` — base 견적(부품·체크 상태).
- `GET /api/spPartnerEstimates/estimateDocuments/{id}` — 협력사 문서들(`getEstimateDocDetailForAllPartners`: `ensureRequiredPartners` + 외부시세 동기화 후 PED별 flat).
- **BOM 검토에서 체크된 항목(`isCheckedItem`)만** 카드화.

## 3. 추천 기준 (기본 선택)

부품(카드)마다 협력사 행들이 비교 테이블로 표시되고, 시스템이 **기본 추천**을 채운다.

### 3.1 기본 추천 = (필요수량 충족 중) 최저 단가
`fetchData` 선정 초기화(`QuoteComparisonPanel.vue`):
- 이미 `selected_partner_estimate_item_id`가 있으면 그 선정을 복원.
- 없으면 그 부품의 협력사 중 최저 단가를 추천하되, **세트 정보가 있는 견적서는 회신 수량 ≥ 필요수량(BOM수량 × (세트+예비))인 협력사 중 최저 단가를 우선**한다. 충족 협력사가 없으면 전체 최저 단가로 fallback + 추천 문구에 "모든 공급처 필요수량 미달" 안내.
- 필요수량은 base 견적 응답의 `setQuantity`/`spareQuantity` + 항목 `analysisMeta.qty`로 계산(`rfqQty.getNeededQty`, RFQ 상세와 공유). 세트 정보 없는 견적서는 기존(전체 최저 단가) 그대로.
- 추천 선정은 화면에서 **점선 amber 라디오 + "추천" 칩**으로 표시되고(미저장 상태), 관리자가 클릭하면 추천에서 빠지고 **사용자 선정**으로 전환(`onSelectPartner` → `recommendedPartners.delete`).

### 3.2 배지 (보조 비교 지표)
협력사 행이 2개 이상일 때:
- **최저가**(`isLowestPrice`): unitPrice 최솟값. 단 모든 협력사 가격이 같으면 배지 없음.
- **최단납기**(`isShortestDelivery`): `deliveryToDays`(납기 텍스트/날짜 → 일수) 최솟값. 모두 같으면 배지 없음.
- **수량 미달**(`isUnderNeeded`, rose): 세트 정보 있을 때 회신 수량 < 필요수량인 행. 수량 셀도 rose 표시. 선정(추천 포함)된 행이 미달이면 카드 헤더에 "선정 수량 미달" 배지.
- `recommendation` 문구: 최저가·최단납기 안내 + 세트 정보 있으면 수량 충족 관련 안내(최저가가 미달이라 다른 협력사 추천 / 전원 미달 시 재요청 검토).
- 카드 헤더 "필요수량"은 세트 정보 있으면 **세트 반영 필요수량**(indigo, 계산 근거 툴팁) + 주문수량 병기, 없으면 기존 주문수량.

> 정리: 자동 선택(추천)은 "필요수량 충족 중 최저 단가"(세트 정보 없으면 "최저 단가"). 최단납기는 배지·문구로 참고만 제공하고 자동 선택엔 쓰지 않는다. 관리자는 추천을 그대로 두거나 다른 협력사를 직접 클릭해 바꾼다.

## 4. 선정 저장 = 협력사 확정

`QuoteComparisonPanel` "저장하기" → `openSaveModal` → `confirmSave`(frontend §5.1):
```
POST /api/spEstimates/items/_batch/selectPartner
  [{ estimateItemId, partnerEstimateItemId }]    // 부품별 선정 협력사
  → SpEstimateService.selectPartnerEstimateItems
      sp_estimate_item.selected_partner_estimate_item_id 세팅
```
- 저장 후 추천(amber)은 사라지고 확정 선정(indigo)으로 바뀐다 → **"이 부품은 이 협력사로 간다"가 DB에 박힘**.
- 저장 모달에서 옵션 선택 시 동시에 상태 변경 가능(아래 §5).
- BomReview 본문에도 라이브 반영(`partner-selected` emit → `handleComparisonPartnerSelected`): 선정 협력사 단가가 BOM 검토 가격/소계에 즉시 반영.

## 5. 협력사 견적완료 → 고객 주문 가능

선정 저장 모달의 라디오(`QuoteComparisonPanel.vue:420-423`): `선정 내역만 저장` / `협력사 견적완료로 상태 변경`.
- `협력사 견적완료` 선택 시 `confirmSave`가 이어서:
  ```
  POST /api/spEstimates/{estimateDocId}/status  { status: '협력사 견적완료' }
    → SpEstimateService.updateStatus
        sp_estimate_document.status = '협력사 견적완료'
        + g5_shop_item.it24 = '협력사 견적완료'   (상품 상태 미러)
  → emit('saved') → BomReview.onComparisonSaved (협력사 견적완료면 fetchItem + handleSave 재동기화)
  ```
- 상단 상태 SelectBox로 직접 바꿔도 동일(`BomReview.handleStatusChange`, 이 경우 견적서 저장 먼저).
- **`g5_shop_item.it24` 미러가 고객(그누보드 쇼핑몰) 측에서 "주문 가능" 판단의 연결고리**다. 상태가 `협력사 견적완료`가 되면 고객은 실제 주문(주문접수)을 할 수 있다.
- 이후 고객이 주문하면 그 데이터는 **BOM 발주** 페이지에서 보이며(발주 = `order_*` 트랙, 견적과 독립), 그 단계는 별도 분석 대상.

## 6. 한 흐름 요약

```
[진입] BOM검토 상세보기 / RFQ내역 상세보기 / RFQ내역 비교버튼
   → BomReview 견적 비교 탭
[추천] 부품별 최저 단가 협력사 자동 추천(점선 amber) + 최저가/최단납기 배지
[선정] 관리자가 그대로 두거나 클릭 변경 → 저장(selectPartner)
   → sp_estimate_item.selected_partner_estimate_item_id 확정
[완료] '협력사 견적완료'로 상태 변경
   → sp_estimate_document.status + g5_shop_item.it24 미러
   → 고객 주문 가능
[다음] 고객 주문 → BOM 발주 (별도 분석)
```

## 7. 미해결 / 주의
- 추천은 **(필요수량 충족 중) 단가 최저** 기준. 납기·재고·MOQ는 자동 선택에 반영되지 않음(배지로만 노출).
- 고객의 "주문 가능" 판정 로직 자체는 그누보드(PHP, `it24` 등) 영역이라 본 백엔드 코드만으로는 확인 불가 — `it24` 미러가 인터페이스 지점.
- 비교 탭은 `orderMode=false`(BOM 검토)에서 견적 트랙만 사용. BOM 발주에서는 같은 패널을 `orderMode=true`로 재사용(order 트랙) — 발주 분석 시 확인.
