# 물류/선적 — 데이터 레퍼런스 & 흐름

선적 테이블·DTO 매핑과 발주→선적 end-to-end. 로직은 [shipment-backend.md](./shipment-backend.md), 프론트는 [shipment-frontend.md](./shipment-frontend.md).

## 1. 테이블

### sp_shipment (선적 1건)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | PK Long | |
| partner_order_document_id | Long (INDEX) | 소속 발주서(POD) |
| status | varchar(50) | 선적 준비/요청/선적/국내도착/통관/완료 |
| ship_date | date | 출고예정일(협력사) |
| shipped_at | date | 선적일(관리자) |
| case_id / case_id_required | varchar(100)/bool | Case ID |
| tracking_number | varchar(100) | Tracking No |
| notes | TEXT | 메모(공용) |
| last_updated_by | varchar(10) | ADMIN/PARTNER |
| history_json | TEXT | 이력 JSON 배열 |
| write_date / modify_date | datetime | |
| carrier, tracking_url, customs_cleared_at, arrived_at, delivered_at | | **현재 미사용**(applyProgress 제외) |

### 배정 = sp_partner_order_item (POI)
- `shipment_id`(→ sp_shipment.id, 항목당 0/1 선적), `ship_qty`(출고수량, 기록용). 선적 생성/배정/삭제가 이 두 컬럼을 갱신.

### 선적 첨부 = sp_file
- refType=`shipment`, refId=shipmentId, fileType=`airwaybill` / `invoice`. 실제 바이너리는 외부 파일서버(pathToken).

## 2. 목록 응답 — `_searchWithPartnerOrders`
`EstimateWithOrders[]`(BOM 발주와 공유 쿼리 `findEstimateListWithPartnerOrders`):
- 견적: id, itId, itName, status, totalAmount, finalAmount, itemCount, writeDate, mbName, `partnerOrders[]`.
- `PartnerOrderWithShipments`(POD): id, mbNo, partnerName, status, orderPrice, memo, deliveryDate, paymentTerms, remittedAt, files[], **shipments[]**, write/modify.
- `SpShipmentDTO`(목록용): id, partnerOrderDocumentId, status, carrier, trackingNumber, trackingUrl, shippedAt, customsClearedAt, arrivedAt, deliveredAt, notes, write/modify, **assignedItemIds[]**. (좌측 목록은 status만 사용)

## 3. 보드 응답 — `GET {docId}/shipments` → ShipmentBoardDTO
- `items[BoardItem]`: orderItemId(POI), estimateItemId, partName, manufacturerName, qty, **shipmentId**, **shipQty**. (발주된 항목만)
- `shipments[SpShipmentProgressDTO]`: id, partnerOrderDocumentId, status, shipDate, shippedAt, caseIdRequired, caseId, trackingNo, memo, airWaybillFile/invoiceFile(FileRef), history[HistoryEntry], updatedAt, updatedBy, **assignedItemIds[]**.
  - FileRef: originFileName, uploadFileName, pathToken, size, uploadedBy, uploadedAt(ISO).
  - HistoryEntry: at, by, fromStatus, toStatus, note.

## 4. 요청 DTO
- **생성/배정** `SpShipmentItemsDTO`: `assignedItemIds[]`, `shipQty`(Map<orderItemId,수량>).
- **진행 저장** `SpShipmentProgressUpsertDTO`: status, shipDate, shippedAt, caseIdRequired, caseId, trackingNo, memo, airWaybillFile/invoiceFile(FileRef), history[], updatedBy. (배정·id 없음)
- 프론트 ProtoData ↔ DTO 변환은 `shipmentService.ts`(ISO↔날짜, ApiFileRef↔ProtoFile).

## 5. 선적 진행 6단계 (주체·필수 입력)
| 단계 | 진입 주체 | 입력(필수) | DB 컬럼 |
|------|----------|-----------|---------|
| 선적 준비 | (생성 시 기본) | — | status |
| 선적 요청 | **협력사** | 출고예정일·Invoice파일 (+Case ID 사용 여부) | ship_date, case_id_required, sp_file(invoice) |
| 선적 | **관리자** | 선적일·Tracking No·AWB파일 (Case ID는 사용 시) | shipped_at, tracking_number, case_id, sp_file(airwaybill) |
| 국내도착 | **협력사** | (상태만, 이후 파일 교체 가능) | status |
| 통관 | **관리자** | (상태만) | status |
| 완료 | **관리자** | (상태만) | status |
- 진행할 때마다 `history_json`에 `{at, by, fromStatus, toStatus, note}` 1건 unshift(최신순).

## 6. End-to-end 흐름
```
BOM 발주(POD/POI 생성)
  → 물류/선적 목록(_searchWithPartnerOrders)에 발주서 노출(미시작)
  → 발주서 선택 → 보드(getShipmentBoard): 미배정 POI 표시
  → 선적 생성(createShipment, POI 배정)
       → sp_shipment 생성(status='선적 준비')
       → POI.shipment_id = 새 선적, ship_qty(선택)
  → [협력사] '선적 요청'(출고예정일·Invoice) → saveProgress
  → [관리자] '선적'(선적일·Tracking·AWB)      → saveProgress
  → [협력사] '국내도착' → [관리자] '통관' → [관리자] '완료'
       → 각 단계 saveProgress(status + history + 첨부 sync)
  → 좌측 목록: doneCount/shipmentCount, 모두 '완료'면 발주서 '완료'
배정 변경: reassignShipmentItems(steal — 다른 선적에서 가져오면 그쪽 해제, ship_qty 초기화)
삭제: deleteShipment(배정 POI 미배정 복귀 + 첨부·행 삭제)
견적서 삭제 cascade: deleteByPartnerOrderDocumentId
```

## 7. 미해결 / 주의
- 서버 검증 부재(상태 역행·권한·필수값) + 보드/진행/삭제 API 협력사 소유권 미검증 → 직접 호출 우회 가능.
- `ship_qty`는 기록용(발주/검증 미연동). carrier 등 5개 컬럼 미사용.
