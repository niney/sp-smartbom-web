# 물류/선적 (발주 → 선적 진행)

발주서(POD)별로 선적을 단계적으로 진행하는 화면. **발주를 내면(POD 생성) 이 화면 목록에 자동으로 나타난다.**
선행 단계는 [bom-order.md](./bom-order.md)(발주). 발주항목(POI)의 `shipment_id`/`ship_qty`가 여기서 채워진다.

> 전수 문서: 프론트 [shipment-frontend.md](./shipment-frontend.md) · 백엔드 [shipment-backend.md](./shipment-backend.md) · 데이터/흐름 [shipment-data.md](./shipment-data.md). 본 문서는 개요/진입.

## 0. 개념

- **물류/선적의 단위 = 발주서(POD, `sp_partner_order_document`)**. BOM 발주에서 `spPartnerOrders/_batch`로 발주서가 생기면, 물류/선적 목록 좌측에 발주서 한 줄로 나타난다(선적 미생성이면 "미시작").
- **관리자 ↔ 협력사가 같은 발주서를 열어 선적 단계를 주고받는다**(역할 교대 진행). 상태/전이/필수값 검증은 **프론트가 담당**하고 서버는 영속화만 한다(`Shipment.types.ts` 헤더 주석).
- 발주서 하나에 **선적 N건**(항목 단위 분할): 발주항목(POI) 일부를 골라 한 선적에 배정.

## 1. 라우트
- `shipment-tracking`, name `ShipmentTracking`, `views/ShipmentTracking.vue`, `meta.requiredRoles: ['ADMIN','PARTNER']`(`router/index.ts:83-87`). SideNav "물류/선적".
- 협력사도 동일 화면(역할로 데이터/주체 분기).

## 2. 목록 — ShipmentTracking.vue

### 2.1 조회
- `GET /api/spPartnerOrders/_searchWithPartnerOrders?page=1&size=100&q=&partnerMbNo=` → `EstimateWithOrders[]`.
  - 백엔드: `SpPartnerOrderResource.searchWithPartnerOrders`(:52) → `mbLevel != 10`이면 `partnerMbNo=principal.mbNo` 강제(협력사 격리) → `searchWithPartnerOrders` → `findEstimateListWithPartnerOrders`(RepositoryImpl:308-376).
  - 그 쿼리가 견적서별 POD 조회 + POD별 첨부(`partner_order_document` ref) + **선적(`spShipmentRepository.findByPartnerOrderDocumentIdIn`)** + 선적별 배정 항목(`SpPartnerOrderItem.shipmentId`) → `PartnerOrderDTO.shipments`.
  - 관리자: `partnerMbNo` 입력 시 해당 협력사만, 협력사: 본인만.

### 2.2 목록 행 = 발주서(POD) 단위 — `rows`(:34-55)
```
견적(EstimateWithOrders) → partnerOrders[] 각각을 한 행으로 펼침
  partnerOrderId(=POD id), itName, partnerName, orderStatus(POD.status),
  shipmentCount = shipments.length,
  doneCount = shipments(status==='완료').length,
  started = shipmentCount>0, allDone = 모두 완료
```
- 배지: 선적 없으면 "미시작", 모두 완료면 "완료", 아니면 "doneCount/shipmentCount 완료".
- 행 클릭 → `select` → 우측 `ShipmentDocBoard`(`:partner-order-doc-id=POD.id`).

### 2.3 응답 타입 (`ShipmentTracking.types.ts`)
- `EstimateWithOrders`: id, itId, itName, status, totalAmount, finalAmount, itemCount, writeDate, mbName, `partnerOrders[]`.
- `PartnerOrderWithShipments`(=POD): id, mbNo, partnerName, status, orderPrice, memo, deliveryDate, paymentTerms, remittedAt, files[], **shipments[]**, write/modify.
- `SpShipmentDTO`: id, partnerOrderDocumentId, status, carrier, trackingNumber, trackingUrl, shippedAt, customsClearedAt, arrivedAt, deliveredAt, notes, write/modify, **assignedItemIds[]**.

## 3. 발주 ↔ 선적 연결 (핵심)

```
BOM 발주(spPartnerOrders/_batch)
  → sp_partner_order_document (POD)         ← 물류/선적 목록의 한 행
       └ sp_partner_order_item (POI)        ← 선적 보드의 BoardItem
물류/선적: 발주서 선택 → 보드(getShipmentBoard)
  → 선적 생성(createShipment): 선택한 POI를 배정
     → sp_partner_order_item.shipment_id / ship_qty 채워짐
     → sp_shipment 행 생성(status='선적 준비')
```
- 보드 항목 `BoardItem`(`shipmentService.ts:12`): orderItemId(POI), estimateItemId, partName, manufacturerName, qty, **shipmentId**, **shipQty**.
- 즉 **BOM 발주 분석에서 남겨둔 POI.shipment_id/ship_qty 연결고리가 여기서 채워진다.**

## 4. 선적 진행 모델 (`Shipment.types.ts`)

### 4.1 6단계 (선형)
`선적 준비 → 선적 요청 → 선적 → 국내도착 → 통관 → 완료` (`PROTO_STATUSES`, `nextStatusOf`).

### 4.2 단계 주체 (역할 교대, `actorForStatus`)
| 단계 진입 | 주체 |
|-----------|------|
| 선적 요청 | **협력사(PARTNER)** |
| 선적 | **관리자(ADMIN)** |
| 국내도착 | **협력사** |
| 통관 | **관리자** |
| 완료 | **관리자** |

### 4.3 전이별 입력 필드 (`fieldsForTransition`)
- **선적 요청**(협력사): 출고예정일(shipDate, 필수), Case ID 사용 여부, Invoice 파일(필수).
- **선적**(관리자): 선적일(shippedAt, 필수), Tracking No(필수), Air Waybill 파일(필수), Case ID(사용 체크 시 필수).
- **국내도착 이후**: AWB/Invoice를 양쪽이 자유 교체(`canEditArrivalFiles`).
- 첨부는 파일서버에 실제 업로드(serviceType=`bom_shipment`, `uploadShipmentFile`) 후 pathToken 보관.

## 5. 선적 API (`shipmentService.ts`)
| 함수 | 메서드·경로 | 용도 |
|------|------------|------|
| `getShipmentBoard(docId)` | `GET /api/spPartnerOrders/{docId}/shipments` | 발주항목 + 선적별 진행 보드 |
| `createShipment(docId, itemIds)` | `POST /api/spPartnerOrders/{docId}/shipments` | 선택 발주항목 배정한 새 선적 |
| `saveShipmentProgress(shipmentId, data)` | `PUT /api/spShipments/{shipmentId}/progress` | 진행(상태/필드/첨부/history) 저장 |
| `reassignShipmentItems(shipmentId, itemIds, shipQty)` | `PUT /api/spShipments/{shipmentId}/items` | 배정 항목 재설정(+출고수량) |
| `deleteShipment(shipmentId)` | `DELETE /api/spShipments/{shipmentId}` | 선적 삭제(항목 미배정 복귀) |
- DTO ↔ ProtoData 변환은 서비스 계층이 담당(ISO↔날짜, ApiFileRef↔ProtoFile).
- `ProtoData`: status, shipDate, shippedAt, caseId(Required), trackingNo, airWaybillFile, invoiceFile, memo, history[], assignedItemIds[].

## 6. 한 흐름 요약
```
발주(POD/POI 생성) → 물류/선적 목록에 발주서 노출(미시작)
  → 발주서 선택 → 보드 → 선적 생성(POI 배정 → shipment_id/ship_qty)
  → 협력사 '선적 요청'(출고예정일·Invoice) → 관리자 '선적'(선적일·Tracking·AWB)
  → 협력사 '국내도착' → 관리자 '통관' → 관리자 '완료'
  → 발주서 행이 doneCount/shipmentCount, 모두 완료면 '완료'
```

## 7. 전수 분석 결과 (요약)
- 보드 UI(`ShipmentDocBoard`/`ShipmentPanel`)·선적 백엔드(`SpShipmentResource`/`Service`/`sp_shipment`)는 전수 완료 → 위 전수 문서 참조.
- 핵심: **배정은 `sp_partner_order_item.shipment_id`/`ship_qty`**, 선적 자체는 `sp_shipment`, 첨부는 `sp_file(refType='shipment')`, 이력은 `history_json`.
- **서버는 검증 없이 프론트 계산값을 통째 저장**(상태/이력) — 단계 게이팅·필수값·되돌리기 권한은 전부 프론트. 보드/진행/삭제 API에 협력사 소유권 검증 없음(목록만 격리). → 잠재 우회 취약점.
- 다음 흐름: 완료 이후(고객 배송/정산)는 그누보드(g5_shop_order) 영역.
