# RFQ 상세 (협력사 견적 입력 페이지)

협력사가 자신에게 들어온 견적요청에 대해 **부품별 견적가·재고·납기 등을 입력하고 회신**하는 화면. RFQ 내역에서 행 클릭으로 진입한다.

> 관련 전수 문서: 백엔드 [rfq-backend.md](./rfq-backend.md) · 데이터 매핑 [rfq-data.md](./rfq-data.md) · 리스트 [rfq-history.md](./rfq-history.md).

## 0. 개념 / 위치

- 흐름상 [rfq-history.md](./rfq-history.md)의 다음 단계. 협력사가 RFQ 내역에서 견적서(자기 PED) 행을 클릭 → 이 상세로 진입 → 견적가 입력 → 저장 → 상태 `협력사 견적완료`로 회신.
- 회신한 값(PEI.selected_price)이 관리자 BOM 검토의 **견적 비교 탭**에 협력사 단가로 노출되어 선정 대상이 된다([bom-review-detail-flows.md](./bom-review-detail-flows.md) F6).
- 라우트: `rfq-history/:id`, name `RfqDetail`, `meta.requiredRoles: ['ADMIN','PARTNER']`(`router/index.ts:100-104`). **`:id`는 PED(sp_partner_estimate_document) id** — RFQ 내역에서 `partner.id`(=PED id)로 push.
- 관리자도 RFQ 내역 협력사행에서 동일 화면에 진입 가능(그 PED의 협력사 mbNo 기준으로 동작 — 대리 입력 가능 구조).

## 1. RfqDetail.vue (입력 컨테이너)

### 1.1 상태/조회
- `id = route.params.id`(PED id). `detail: EstimateDetail | null`(=`SpPartnerEstimateDocDetailDTO`).
- `fetchDetail`(:78-91): `GET /api/spPartnerEstimates/partnerEstimateDocuments/{id}`
  → 백엔드 `getEstimateDocDetailByPartnerDoc(pedId)` → `buildEstimateDocDetail`
  → 문서정보 + `findDetailItemsForPartner`(estimate_item ⨝ pcb_parts ⨝ partner_estimate_item flat) + PEI 첨부.
- `statusOptions`(:23-26): `협력사 견적접수` / `협력사 견적완료`.

### 1.2 항목 입력 모델 (partnerSelectedPrice 누적)
- `getDefaultSelectedPrice`: 빈 기본값(pkg/qty는 base 견적에서, 나머지 0). 단 **세트 정보가 있는 견적서는 qty 기본값을 세트 반영 필요수량으로 보정**(`getDefaultQty` = max(base qty, `getNeededQty`)) — §2.5.
- `getEffectiveSelectedPrice`(:37-52): 기존 `partnerSelectedPrice` 위에 base 머지 — 입력 시작점.
- 항목별 핸들러가 각 입력을 `item.partnerSelectedPrice`에 반영:
  - `handleUnitPriceUpdate`(단가) / `handleQtyUpdate`(수량) / `handleStockUpdate`(재고) → selectedPrice의 unitPrice/qty/stock 갱신.
  - `handleDateCodeUpdate` → `item.partnerDateCode`. `handleDeliveryDateUpdate` → `item.partnerDeliveryDate`.
- `totalEstimatePrice`(:132-138): Σ(unitPrice × qty) — 문서 합계.

### 1.3 저장 (handleSave) — :140-182
```
POST /api/spPartnerEstimates/partnerEstimateDocuments/{id}
body {
  mbNo: detail.mbNo,                     // PED의 협력사
  estimatePrice: totalEstimatePrice,     // 합계 박제
  deliveryDate: 항목 deliveryDate 중 가장 늦은 값,
  items: [{ estimateItemId,
            selectedPrice: JSON.stringify(getEffectiveSelectedPrice(item)),
            status: partnerStatus?, memo: partnerMemo?,
            dateCode: partnerDateCode?, deliveryDate: partnerDeliveryDate? }]
}
```
- 백엔드 `updateEstimateDocByPartnerDoc(pedId, dto)` → `doUpdateEstimateDoc`(SpEstimateService:936-990):
  - **문서 레벨(PED)**: estimatePrice/status/memo/deliveryDate를 null 아닌 것만 갱신.
  - **항목 레벨(PEI)**: 각 item에 대해 `findByEstimateItemIdAndPartnerEstimateDocumentId(estimateItemId, ped.id)`로 PEI를 찾아 selectedPrice/status/memo/dateCode/deliveryDate 갱신(없으면 skip).
  - 수정 후 `buildEstimateDocDetail`로 재조회 반환 → 프론트 `detail` 갱신.

### 1.4 상태 변경 (handleStatusChange) — :54-76
```
POST /api/spPartnerEstimates/partnerEstimateDocuments/{id}  body { mbNo, status }
```
- 같은 엔드포인트(`updateEstimateDocByPartnerDoc`)에 status만 전달 → PED.status 갱신. (`협력사 견적완료`로 회신 완료 표시)

## 2. RfqItemTable.vue (입력 테이블)

`components/rfq/RfqItemTable.vue`. props `items: ItemDTO[]`.

| 컬럼 | 소스/동작 |
|------|-----------|
| NO | index+1 |
| 제품명 / 상세 / 제조사 | `partName` / `description` / `manufacturerName` (pcb_parts, 읽기) |
| **재고(stock)** | 입력(숫자만) → `update-stock` |
| **D/C(dateCode)** | 입력(텍스트) → `update-date-code` |
| MOQ | 표시만 (`getPrice(item).moq`) |
| 필요수량 | 세트 정보 있을 때만 표시. `getNeededQty` = BOM수량 × (세트+예비), 툴팁에 계산 근거 |
| **수량(qty)** | 입력(숫자만) → `update-qty`. 필요수량 미달이면 rose 테두리 + "필요수량 미달" 표시 |
| **단가(unitPrice)** | 입력(숫자만) → `update-unit-price` |
| 합계금액 | `unitPrice × qty` (계산 표시) |
| **납기일(deliveryDate)** | `<input type=date>` → `update-delivery-date` |

- `getPrice`(:17-20): `partnerSelectedPrice` 우선, 없으면 base 견적(qty/pkg) 기반 기본값(qty는 세트 보정, §2.5).
- 숫자 입력은 `keydown`에서 숫자 외 차단 + `input`에서 `replace(/[^0-9]/g,'')`.
- tfoot에 총 합계금액(`totalEstimatePrice`) + 세트 정보 있을 때 "필요수량 미달 N건" rose 배지.
- 협력사가 채우는 핵심 4값: **재고·D/C·수량·단가·납기일** (제품 정보는 관리자가 정한 base 그대로 읽기).

## 2.5 세트수량 반영 (필요수량 보정·경고)

세트수량/예비수량은 견적서 문서 레벨(`sp_estimate_document.set_quantity/spare_quantity`)에 저장되며, RFQ 상세 응답 `SpPartnerEstimateDocDetailDTO`에 `setQuantity`/`spareQuantity`로 내려온다(`buildEstimateDocDetail`에서 복사).

- **설계 원칙**: 합계 공식(`unitPrice × 입력 qty`)은 바꾸지 않는다 — 수량은 협력사의 입력값이고, 합계 = `PED.estimatePrice` 박제 = Σ(행 합계) 정합이 유지되어야 한다. 세트 반영은 **수량 기본값 보정 + 경고**로 한다.
- **활성 조건**: `hasSetInfo` = `setQuantity != null || spareQuantity != null`. 세트 정보가 없는 기존 견적서는 동작 변화 없음.
- **필요수량**: `getNeededQty`(`components/rfq/rfqQty.ts`) = `analysisMeta.qty`(BOM 1세트당 수량, 없으면 1) × `getQuantityMultiplier`(세트+예비, priceService 공유).
- **기본값 보정**: 협력사 미입력 항목의 qty 기본값 = max(base qty, 필요수량) — `RfqDetail.getDefaultQty` ↔ `RfqItemTable.defaultQty` 동일 로직(양쪽이 같아야 표시·저장 일치).
- **소급 한계**: 이미 `partnerSelectedPrice`가 있는 항목은 그 qty가 우선이므로 보정이 소급되지 않음 → **미달 경고**(행 rose 테두리 + footer "필요수량 미달 N건")로만 커버.
- 헤더에 "세트 N · 예비 M" indigo 칩 표시(RfqDetail).
- 관리자 대리 입력도 같은 화면이므로 동일하게 동작.

## 3. 요청 DTO — SpPartnerEstimateDocUpdateDTO
- 문서: `mbNo`(필수), `estimatePrice`, `status`, `memo`, `deliveryDate`, `items[]`.
- `ItemUpdateDTO`: `estimateItemId`(필수, 매칭키), `selectedPrice`(JSON text), `status`, `memo`, `dateCode`, `deliveryDate`.
- 저장과 상태변경이 **동일 DTO/엔드포인트**를 공유 — 상태만 바꿀 땐 items 없이 status만.

## 4. 데이터 반영 경로 (협력사 입력 → 관리자 비교)

```
협력사 RfqDetail 저장
  → PEI(sp_partner_estimate_item).selected_price / date_code / delivery_date 갱신
  → PED(sp_partner_estimate_document).estimate_price / delivery_date / status 갱신
관리자 BOM검토 > 견적비교탭 (GET .../estimateDocuments/{estimateDocId})
  → findDetailItemsForPartner가 PEI.selected_price를 partnerSelectedPrice로 노출
  → 관리자가 부품별 협력사 선정 (selected_partner_estimate_item_id)
```
- 즉 **RfqDetail은 PEI를 채우는 쓰기 화면**, **견적비교탭은 그 PEI를 읽어 선정하는 화면**. 동일한 `sp_partner_estimate_item` 행을 양쪽이 공유한다.

## 4.5 관리자 관점 (협력사 입력값 조회·수정)

같은 RfqDetail 화면을 **관리자도** 사용한다. RFQ 내역 리스트에서 협력사별로 진입한다.

- **어떤 협력사에게 요청했는지**: `RfqHistory.vue`의 그룹 테이블이 견적서별 `partnerEstimates[]`(요청받은 협력사들의 PED)을 서브행으로 나열(`rfq-history.md` §3). 일반 협력사 + 기본 3사.
- **협력사 입력값 조회**: 협력사 서브행 클릭 → `goToDetail(partner)`(RfqHistory.vue:106) → `RfqDetail`(`partner.id` = 그 협력사 PED id). 같은 `GET .../partnerEstimateDocuments/{pedId}`로 그 협력사가 입력한 PEI 값(단가/재고/D/C/수량/납기)을 그대로 표시.
- **수정 가능**: RfqDetail은 역할 분기가 없어 관리자도 `RfqItemTable` 입력 + `handleSave`로 그 협력사의 PEI/PED를 직접 수정·저장할 수 있다(대리 입력). 호출 body의 `mbNo`는 `detail.mbNo`(해당 PED 협력사)로 고정되므로, 어느 협력사 행으로 들어갔느냐가 곧 수정 대상 협력사다.
- 즉 관리자 워크플로우: RFQ 내역에서 **요청한 협력사 목록 확인 → 각 협력사 상세에서 회신값 열람(필요 시 보정) → BOM 검토 견적비교탭에서 부품별 선정**.

```
RfqHistory(관리자, 그룹)  ── 견적서 N ─┬─ 협력사 A (PED a)  ─click→ RfqDetail(a)  열람/수정
                                      ├─ 협력사 B (PED b)  ─click→ RfqDetail(b)
                                      └─ [기본 협력사 3사] (PED ...) ─click→ RfqDetail(...)
```

## 5. 미해결 / 주의
- 엔드포인트는 `partnerEstimateDocuments/{pedId}`(PED 기준)와 `estimateDocuments/{id}`(estimate_document 기준, mbNo로 PED 탐색, `updateEstimateDocForPartner`) 두 경로가 있음 — RfqDetail은 **PED 기준**을 사용.
- `mbNo`를 프론트가 body로 보냄(`detail.mbNo`). 백엔드 PED-기준 경로는 pedId로 PED를 찾으므로 mbNo는 사실상 참고값 — **호출자가 그 PED 소유 협력사인지에 대한 서버 검증은 없음**(인증만). 관리자 대리 입력이 가능한 것도 이 때문.
- 협력사가 상태를 `협력사 견적완료`로 바꾸는 것과, 관리자가 BOM 검토 문서 상태를 `협력사 견적완료`로 바꾸는 것은 **다른 테이블**(PED.status vs sp_estimate_document.status). 혼동 주의.
