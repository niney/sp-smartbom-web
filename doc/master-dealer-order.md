# 마스터딜러 — 발주 계층 (5단계)

견적과 동일한 `parent_mb_no` 패턴을 발주(POD/POI)에 적용 + 마스터딜러 발주 상세 화면.
DB는 [master-dealer-data.md](./master-dealer-data.md) §3, 개요는 [master-dealer.md](./master-dealer.md).

---

## 1. 발주 생성 — `parent_mb_no` 기록 (백엔드)

### `SpPartnerOrderResource.createBatch` (`POST /api/spPartnerOrders/_batch`)

```java
int parentMbNo = principal.getMbLevel() == 10 ? 0 : (int) principal.getMbNo();
return spPartnerOrderService.createPartnerOrderBatch(batchDTO, parentMbNo);
```

- 관리자=0(직접 발주), 마스터딜러=본인 mb_no(하위 협력사 재발주).

### `SpPartnerOrderService.createPartnerOrderBatch(batchDTO, parentMbNo)`

- **docKey에 parent 포함**: `estimateDocId + "_" + mbNo + "_" + parentMbNo` — 발주서 캐시(`docCache`) 키.
- **POD upsert**: `findByEstimateDocumentIdAndMbNoAndParentMbNo(docId, mbNo, parentMbNo)` → 신규 시 `setParentMbNo`.
- **결제/첨부 헬퍼도 parent 반영**: `applyPaymentInfo(payments, docCache, parentMbNo, now)`, `saveAttachedFiles(files, docCache, parentMbNo, now)` — 동일 docKey와 `...AndParentMbNo` 조회.
- 리포지토리 신규: `SpPartnerOrderDocumentRepository.findByEstimateDocumentIdAndMbNoAndParentMbNo`, `findByEstimateDocumentIdAndParentMbNo`.

## 2. 발주 목록 격리

### `SpEstimateDocumentRepositoryImpl.findEstimateListWithPartnerOrders`

```java
if (searchParam.getMasterDealerMbNo() != null) {        // 마스터딜러: 두 트랙
    int md = searchParam.getMasterDealerMbNo().intValue();
    orderWhere.and(pod.mbNo.eq(md).or(pod.parentMbNo.eq(md)));
} else if (searchParam.getPartnerMbNo() != null) {      // 협력사
    orderWhere.and(pod.mbNo.eq(searchParam.getPartnerMbNo().intValue()));
} else {                                                // 관리자: 직접발주만
    orderWhere.and(pod.parentMbNo.eq(0));
}
```

- 관리자는 마스터딜러가 하위에 보낸 발주서를 보지 않는다.
- 마스터딜러 두 트랙 조회는 [master-dealer-shipment.md](./master-dealer-shipment.md) 참조(물류 목록과 동일 쿼리·식별).

## 3. 발주 준비 API — `getMasterDealerOrderPrep`

마스터딜러가 받은 발주에 대해, **견적 단계에서 선정한 하위 협력사(`selected_sub`)와 견적가**를 발주 기본값으로 제공.

### `SpPartnerOrderResource` (`GET /api/spPartnerOrders/masterDealer/orderPrep/{itId}`)

- `@AuthenticationPrincipal`의 mb_no를 masterMbNo로 사용.
- 반환 `MasterDealerOrderPrepDTO`:

| 필드 | 의미 |
|------|------|
| `estimateDocumentId`, `itId`, `itName` | 견적서 식별 |
| `items[]` | 항목 리스트 |
| `items[].estimateItemId`, `partName`, `qty` | 견적 항목 |
| `items[].subMbNo`, `subPartnerName` | 선정 하위 협력사 |
| `items[].subUnitPrice`, `subSelectedPrice` | 하위 견적 단가 / 가격 JSON(발주가 기본값·박제 기준) |

### 서비스 (`SpEstimateService.getMasterDealerOrderPrep`)

- `findByItId(itId)` → 마스터딜러 견적 PED(`...AndMbNoAndParentMbNo(docId, masterMbNo, 0)`) → PEI들.
- 각 PEI의 `selectedSubPartnerEstimateItem`에서 하위 협력사 mb_no/이름/단가(`parseSelectedPriceVo`)를 채움.

## 4. 마스터딜러 발주 상세 화면 — `src/views/PurchaseOrderDetailMaster.vue`

라우트: `purchase-order-history/:itId`에서 `role==='MASTER_DEALER'` → `PurchaseOrderDetailMaster`(그 외 `PurchaseOrderDetail`).
진입: 발주 내역(`RfqHistoryPartner`형 `PurchaseOrderHistoryPartner`, 마스터딜러 격리=자기 POD) → 행 클릭.

### 동작

- `GET /api/spPartnerOrders/masterDealer/orderPrep/{itId}` 로 항목별 선정 하위 협력사 + 견적가 로드.
- **발주 단가**는 `editPrice[estimateItemId]`로 표시(견적가 기본, **수정 가능**).
- `orderable` = `subMbNo != null`인 항목만 발주 대상(견적 미선정 항목은 "발주 불가" 표시).
- [발주] → `(estimateDocumentId, subMbNo)` 단위 그룹핑 → `PurchaseOrderConfirmModal`(결제조건/송금/첨부) → `POST /api/spPartnerOrders/_batch`.
  - 각 항목 `selectedPrice` = 하위 견적 JSON 기반 + 수정 단가(`buildSelectedPrice`).
  - `mbNo` = 선정 하위 협력사 → POD `parent_mb_no=마스터딜러`(컨트롤러 자동).
  - 첨부는 `uploadBomFile`, payments/files는 그룹 단위.

### 발주가 정책

- 마스터딜러가 하위에 내는 발주가 = **견적 하위 선정가 자동(수정 가능)**.
- 관리자→마스터딜러 발주가(마진 포함)와 마스터딜러→하위 발주가(마진 전)는 분리된다.

## 5. 비고

- POI의 `selected_sub_order_item_id`/`margin_rate` 컬럼은 마련돼 있으나, 현재 발주 화면은 **견적 `selected_sub` 연동**으로 동작(발주 단계 자체의 하위 재선정/마진 UI는 미사용).
- 발주 단계 마스터딜러 흐름 확정: "발주 화면에서 하위 선택", 발주가="견적 하위 선정가 자동(수정 가능)".
