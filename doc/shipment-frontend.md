# 물류/선적 — 프론트엔드 전수 분석

목록·보드·진행 패널·진행 모델·API 클라이언트 전수. 백엔드는 [shipment-backend.md](./shipment-backend.md), 데이터는 [shipment-data.md](./shipment-data.md), 개요는 [shipment.md](./shipment.md).

## 0. 의존성
```
ShipmentTracking.vue (목록 + 컨테이너)
└─ ShipmentDocBoard.vue (발주서별 선적 보드)
   └─ ShipmentPanel.vue (선적 1건 진행 패널)
services/shipmentService.ts  · views/Shipment.types.ts(진행모델) · views/ShipmentTracking.types.ts(목록)
services/uploadService.ts(uploadShipmentFile) · composables(useCurrentUser/useToast) · utils/statusStyle
```

## 1. ShipmentTracking.vue (목록 + 2분할 컨테이너)
- 역할: `useCurrentUser`로 `isAdmin`. 헤더에 현재 로그인 역할 배지.
- 조회 `fetchList`(:57): `GET /api/spPartnerOrders/_searchWithPartnerOrders?page=1&size=100&q=&partnerMbNo=`(관리자만 partnerMbNo 입력) → `EstimateWithOrders[]`.
- `rows`(:34-55): 견적의 `partnerOrders[]`(=POD)를 **발주서마다 한 줄**로 평탄화 — partnerOrderId(POD id), itName, partnerName, orderStatus(POD.status), shipmentCount, doneCount(status==='완료'), started, allDone.
- 좌측 목록(발주서) 클릭 → `select` → 우측 `ShipmentDocBoard`(`:partner-order-doc-id`). 배지: 미시작/완료/`done/count 완료`.
- `onPanelChanged`(:85): 보드의 `changed` 이벤트 → `fetchList` 재조회(좌측 집계 갱신).

## 2. ShipmentDocBoard.vue (발주서별 선적 보드)
- 로드 `load`(:33): `getShipmentBoard(docId)` → `board{items, shipments}`. `watch(partnerOrderDocId)`로 발주서 바뀌면 편집상태 리셋+재로드.
- **항목 그룹핑**: `unassigned`(shipmentId==null), `itemsOf(shipmentId)`.
- **선적 생성**(:71-87): 미배정 항목 체크(`createSelected`) → `doCreate` → `createShipment(docId, ids)`. "선택 N건" / "전체로".
- **선적 삭제**(:90): confirm → `deleteShipment` → 재로드.
- **배정 편집(인라인)**(:106-148): `startEdit`로 현재 항목+전체 출고수량 프리필 → `board.items` 중 체크(`editIds`), 다른 선적 항목 체크 시 "→ 선적 #N"(steal 표시) → `saveEdit` → `reassignShipmentItems(shipmentId, editIds, shipQty)`(빈칸 null, 정수·음수 가드).
- **in-place 패치**(`onShipmentSaved`:55): 패널 저장 결과를 `board.shipments[i]`만 교체(전체 reload 안 함) → 형제 카드 미저장 입력 보존. `emit('changed')`로 좌측 집계만 갱신.
- 각 선적 카드에 `ShipmentPanel :shipment="s"`.

## 3. ShipmentPanel.vue (선적 1건 진행)
- 역할: `myRole`(ADMIN 외 전부 PARTNER 취급, :34). prop `shipment: ProtoData`를 **로컬 복사**(`reload`:99, 낙관적 편집). `watch(shipment)`로 재동기화.
- **진행 계산**(:109-116): `currentStatus`, `nextStatus`(`nextStatusOf`), `nextActor`(`actorForStatus`), `isMyTurn`(nextActor===myRole), `isDone`(nextStatus===null), `transitionFields`(`fieldsForTransition`), `arrivalFilesEditable`(`canEditArrivalFiles`).
- **스텝퍼**(:298-327): 6단계 `stepState`(done/current/todo).
- **전이(advance)**(:223-257): 내 차례일 때만. 필수값 검증(프론트) → 해당 필드만 data 반영 → status=to, history.unshift → `persist`(저장 후 initForm).
- **되돌리기(revert)**(:268-283): `canRevert`(현재 상태 진입 주체==내 역할) → 한 단계 전으로 + history.
- **파일**: 전이 폼 파일은 임시 `form`에 업로드 보관(`onFormFile`), 진행 시 커밋. **국내도착 이후**(`arrivalFilesEditable`)는 `onArrivalFile`로 즉시 업로드+저장(history 기록), `removeArrivalFile`로 제거.
  - 업로드 `uploadToProtoFile`(:127): `uploadShipmentFile`(serviceType=`bom_shipment`) → ProtoFile(pathToken 등).
- **메모**(:286-292): `memoDraft` → `saveMemo`(양쪽 항상).
- **persist**(:163-180): `saveShipmentProgress(id, data)` → `emit('saved', data)`. 실패 시 `reload`로 prop 롤백.
- 값 요약(협력사/관리자 색 구분), 변경 이력(history, 주체 배지), 마지막 변경 표시. Tracking No 복사, 첨부 다운로드(`getShipmentFileDownloadUrl`).

## 4. 진행 모델 — Shipment.types.ts
- `PROTO_STATUSES`: 선적 준비 → 선적 요청 → 선적 → 국내도착 → 통관 → 완료. `PROTO_DEFAULT_STATUS='선적 준비'`.
- `nextStatusOf`(선형 다음 단계), `actorForStatus`(선적요청=PARTNER, 선적=ADMIN, 국내도착=PARTNER, 통관=ADMIN, 완료=ADMIN), `statusIndex`, `canEditArrivalFiles`(국내도착 이상).
- `fieldsForTransition`:
  - 선적 요청(협력사): shipDate(필수), caseIdRequired(선택), invoiceFile(필수)
  - 선적(관리자): shippedAt(필수), trackingNo(필수), airWaybillFile(필수), caseId(caseIdRequired면 필수)
  - 국내도착~: 없음(파일 교체 영역에서 처리)
- `ProtoData`: id, status, shipDate, shippedAt, caseIdRequired, caseId, trackingNo, airWaybillFile/invoiceFile(ProtoFile), memo, history[], updatedAt, updatedBy, assignedItemIds[].

## 5. shipmentService.ts (API + DTO 변환)
| 함수 | 메서드·경로 |
|------|------------|
| `getShipmentBoard(docId)` | GET `/api/spPartnerOrders/{docId}/shipments` |
| `createShipment(docId, itemIds)` | POST 〃 `{assignedItemIds}` |
| `saveShipmentProgress(shipmentId, data)` | PUT `/api/spShipments/{id}/progress` |
| `reassignShipmentItems(shipmentId, itemIds, shipQty)` | PUT `/api/spShipments/{id}/items` |
| `deleteShipment(shipmentId)` | DELETE `/api/spShipments/{id}` |
- 변환: ISO↔`YYYY-MM-DD`(`isoToDateStr`/`dateStrToIso`), ApiFileRef↔ProtoFile(`toProtoFile`/`toApiFile`), ApiProgress→ProtoData(`toProtoData`), ProtoData→Upsert(`toUpsertDTO`).
- 실패(`!res.ok || !json.result`)는 빈 보드로 삼키지 않고 throw — "발주 항목 없음"과 구분.

## 6. 역할별 차이 (프론트가 강제)
| | 관리자(ADMIN) | 협력사(PARTNER) |
|--|--------------|-----------------|
| 목록 | partnerMbNo 필터 입력칸 노출, 전체 | 본인 발주서만(백엔드 격리) |
| 진행 단계 | 선적·통관·완료 진입 | 선적 요청·국내도착 진입 |
| isMyTurn | nextActor==='ADMIN'일 때 | nextActor==='PARTNER'일 때 |
| 공통 | 메모·국내도착 이후 파일 교체·되돌리기(본인이 올린 단계) | 동일 |

> **모든 단계 게이팅·필수값·되돌리기 권한은 프론트 판단**. 서버는 그대로 저장하므로, 직접 API 호출 시 우회 가능(backend §10).
