# 물류/선적 — 백엔드 전수 분석

선적 보드·생성·진행·배정·삭제의 모든 백엔드 코드 전수. **상태/전이/필수값 검증은 프론트 책임, 서버는 영속화만** 한다(`SpShipmentService` 클래스 주석, `SpShipmentProgressUpsertDTO` 주석).
프론트는 [shipment-frontend.md](./shipment-frontend.md), 데이터 매핑은 [shipment-data.md](./shipment-data.md). 목록·발주 연계는 [bom-order-backend.md](./bom-order-backend.md).

## 1. 엔드포인트 (SpShipmentResource)

| 동작 | 메서드·경로 | Service |
|------|------------|---------|
| 목록 | `GET /api/spPartnerOrders/_searchWithPartnerOrders` | `SpEstimateService.searchWithPartnerOrders` (BOM 발주와 공유) |
| 보드 조회 | `GET /api/spPartnerOrders/{docId}/shipments` | `getBoard(docId)` |
| 선적 생성 | `POST /api/spPartnerOrders/{docId}/shipments` | `createShipment(docId, dto)` |
| 진행 저장 | `PUT /api/spShipments/{shipmentId}/progress` | `saveProgress(shipmentId, dto)` |
| 배정 편집 | `PUT /api/spShipments/{shipmentId}/items` | `reassignShipmentItems(shipmentId, dto)` |
| 삭제 | `DELETE /api/spShipments/{shipmentId}` | `delete(shipmentId)` |

모두 `@JwtAuth`. **단계 주체·협력사 격리 검증 없음**(목록만 `searchWithPartnerOrders`에서 mbLevel로 격리). 보드/진행/삭제는 docId/shipmentId만으로 동작.

## 2. 보드 조회 — getBoard (SpShipmentService:75-139)
- POD(`partnerOrderDocumentId`)로 발주서 확인 → estimate_document.id 추출.
- **BoardItem**(:95-110): `findDetailItemsForOrder(estimateDocId, docId)`(표시필드: partName/manufacturerName/qty)에서 `orderItemId != null`(발주된 항목)만 → POI(`findByPartnerOrderDocumentId`)에서 `shipment_id`/`ship_qty` 결합.
- **선적별 진행**(:120-132): `findByPartnerOrderDocumentIdOrderByIdAsc`(생성순) → `toProgressDTO`(첨부 `sp_file` refType=`shipment` 일괄 로드, N+1 방지) + `assignedItemIds`(POI.shipment_id 역집계).
- 응답 `ShipmentBoardDTO{partnerOrderDocumentId, items[BoardItem], shipments[SpShipmentProgressDTO]}`.

## 3. 선적 생성 — createShipment (:148-170)
1. `SpShipment` 신규: status=`선적 준비`(`DEFAULT_PROGRESS_STATUS`), write/modify=now → save.
2. `reassignItems(docId, newShipmentId, assignedItemIds, now)`: 요청 항목을 이 선적에 배정.
3. `applyShipQty(shipmentId, dto.shipQty, now)`: 출고수량 기록.
- 반환 `SpShipmentProgressDTO`(+ assignedItemIds).

## 4. 진행 저장 — saveProgress (:175-192)
- `applyProgress`(:351-361): **프론트가 계산한 전체 상태를 통째로** SpShipment에 반영 — status/shipDate/shippedAt/caseIdRequired/caseId/trackingNumber/notes(memo)/lastUpdatedBy/historyJson(History 직렬화). **검증 없음, 배정 미변경.**
- `syncShipmentFiles`(:392-421): AWB/Invoice 첨부 동기화 — incoming pathToken이 기존과 같으면 무동작, null이면 삭제, 다르면 교체(`sp_file` refType=`shipment`, fileType=`airwaybill`/`invoice`).
- history는 `SpShipment.history_json`(TEXT)에 JSON 직렬화/역직렬화(`writeHistoryJson`/`readHistoryJson`, 실패 시 빈 리스트).

## 5. 배정 편집 — reassignShipmentItems (:197-235, steal-aware)
1. **빠진 항목 미배정**(:212-224): 현재 이 선적 항목 중 요청에 없는 것 → `shipment_id=null`, `ship_qty=null`.
2. **요청 항목 배정**(`reassignItems`:293-320): 발주서 소속 검증(`BusinessException` if not), **다른 선적 항목이면 steal**(shipment_id 재설정 + ship_qty=null 초기화).
3. `applyShipQty`: 현재 배정 항목에 한해 출고수량 갱신.

## 6. 삭제 — delete (:240-259) / cascade (:264-286)
- `delete(shipmentId)`: 배정 항목 미배정 복귀(shipment_id/ship_qty=null) → 첨부(`sp_file` refType=shipment) 삭제 → 선적 행 삭제.
- `deleteByPartnerOrderDocumentId`(:264-286): **견적서 삭제 cascade**(`SpEstimateService.delete` → POD 정리 시 호출). 발주서의 전 선적·배정·첨부 정리.

## 7. 엔티티 — sp_shipment (SpShipment)
| 컬럼 | 타입 | 용도 |
|------|------|------|
| id | PK Long | |
| partner_order_document_id | Long (INDEX) | 소속 발주서(FK 아님, 컬럼만) |
| status | varchar(50) | 진행 단계 |
| ship_date | date | 출고예정일(협력사) |
| shipped_at | date | 선적일(관리자) |
| case_id / case_id_required | varchar(100) / bool | Case ID |
| tracking_number | varchar(100) | Tracking No |
| notes | TEXT | 메모 |
| last_updated_by | varchar(10) | ADMIN/PARTNER |
| history_json | TEXT | 이력 JSON |
| write_date / modify_date | datetime | |
| **(미사용)** carrier, tracking_url, customs_cleared_at, arrived_at, delivered_at | | 엔티티엔 있으나 `applyProgress`가 안 씀(레거시/예약) |

- **배정은 sp_partner_order_item.shipment_id / ship_qty** 에 저장(SpShipment에 항목 FK 없음). 항목→0/1 선적.
- 첨부는 `sp_file`(refType=`shipment`, refId=shipmentId, fileType=`airwaybill`/`invoice`).

## 8. 리포지토리 (SpShipmentRepository)
- `findByPartnerOrderDocumentId`, `findByPartnerOrderDocumentIdOrderByIdAsc`(보드 카드 순서), `findByPartnerOrderDocumentIdIn`, `deleteByPartnerOrderDocumentId(+In)`. (전부 파생 메서드)
- POI 측: `findByPartnerOrderDocumentId`, `findByShipmentId`, `findByShipmentIdIn`(SpPartnerOrderItemRepository).

## 9. DTO
- **ShipmentBoardDTO**: partnerOrderDocumentId, items[BoardItem{orderItemId, estimateItemId, partName, manufacturerName, qty, shipmentId, shipQty}], shipments[SpShipmentProgressDTO].
- **SpShipmentProgressDTO**: id, partnerOrderDocumentId, status, shipDate, shippedAt, caseIdRequired, caseId, trackingNo, memo, airWaybillFile/invoiceFile(FileRef), history[HistoryEntry], updatedAt, updatedBy, assignedItemIds[]. (FileRef: originFileName/uploadFileName/pathToken/size/uploadedBy/uploadedAt; HistoryEntry: at/by/fromStatus/toStatus/note)
- **SpShipmentProgressUpsertDTO**: status/shipDate/shippedAt/caseIdRequired/caseId/trackingNo/memo/airWaybillFile/invoiceFile/history/updatedBy (id·assignedItemIds 없음 — 배정은 별도 API).
- **SpShipmentItemsDTO**: assignedItemIds[], shipQty(Map<orderItemId,수량>) — 생성·배정 공용.

## 10. 미해결 / 주의
- **서버 검증 부재**: 진행 저장은 프론트 계산값을 그대로 신뢰(상태 역행·권한·필수값 미검증). 또한 보드/진행/삭제 API에 **협력사 소유권 검증이 없음** — shipmentId/docId만 알면 접근 가능(목록만 격리).
- SpShipment의 carrier/tracking_url/customs_cleared_at/arrived_at/delivered_at는 현재 진행 로직에서 미사용.
- `ship_qty`는 "기록용"(주석) — 발주 수량/검증과 연동되지 않음.
