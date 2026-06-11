# 물류/선적

## Purpose

협력사 발주서(partnerOrderDocument) 단위의 선적/물류 진행을 6단계 흐름으로 추적하는 모듈이다. 한 발주서를 **여러 선적으로 분할**하고 발주 항목을 골라 배정할 수 있으며(항목 단위), 각 선적이 독립적으로 단계를 진행한다. 관리자(ADMIN)와 협력사(PARTNER)가 **번갈아** 단계를 진행하는 협업 흐름이 핵심이고, 단계별로 Air Waybill / Invoice 첨부와 Tracking No·Case ID 등을 수집한다. 메뉴 "물류/선적"(`/shipment-tracking`)으로 두 역할 모두 접근한다.

> 이 모듈은 localStorage 기반 목업(구 `ShipmentProto*`)에서 출발해 백엔드 연동 실페이지로 승격됐고, 이후 발주서당 N선적(항목 분할)으로 확장됐다.

2026-06-11부터 진행 머신이 **PCB 발주서에도 공용**된다: `sp_shipment.order_type`('BOM'/'PCB')으로 발주서 종류를 구분하고, 진행 저장/삭제 API와 `ShipmentPanel`은 무수정 재사용, 목록/보드만 PCB 전용 화면(`/pcb-shipment-tracking`)이 따로 있다. PCB 선적은 항목 배정이 없다(발주서=거래 1건). → [PCB 협력사 흐름](pcb-partner-order.md)·[BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)

## Architecture

**주요 파일:**
- `src/views/ShipmentTracking.vue` — 메인 페이지(라우트 `/shipment-tracking`). 좌측: 발주서 목록(진행 집계 배지), 우측: 선택 발주서의 `ShipmentDocBoard`. 검색(q, 관리자만 partnerMbNo). **마스터딜러는 좌측이 주문건(itId) 단위 그룹**으로 바뀐다(① 하위에서 받기=입고 → ② 관리자에 보내기=출고).
- `src/components/shipment/ShipmentListRowItem.vue` — 좌측 목록 행 컴포넌트(`flat`/`grouped` 모드). 평면 목록(관리자/협력사)과 마스터딜러 그룹 목록이 행 마크업을 공유.
- `src/components/shipment/ShipmentDocBoard.vue` — 발주서 1건의 **선적 보드**: ① 미배정 항목(체크박스 + "전체로/선택으로 선적 생성"), ② 선적 카드 N개(인라인 배정 피커·"→ 선적 #X" steal 배지·출고수량 입력·삭제), 각 카드에 진행 패널. prop `forcedRole`을 받아 `ShipmentPanel`에 전달.
- `src/components/shipment/ShipmentPanel.vue` — 선적 1건의 **6단계 진행 패널**(스텝퍼, 내 차례/대기, 전이 폼, 파일 첨부/교체, 메모, 변경 이력). prop `shipment: ProtoData`로 받고 저장은 shipmentId 기준.
- `src/views/Shipment.types.ts` — 진행 도메인 타입과 **상태머신 로직**(상태 enum, 전이 규칙, 단계 주체, 단계별 입력 필드). `ProtoData.shipQty`(PCB 분할 선적 기록용, BOM 미사용) 포함.
- `src/views/ShipmentTracking.types.ts` — 좌측 목록/검색(`_searchWithPartnerOrders`) 응답 DTO. `ShipmentListRow`/`MasterDealerGroup`/`ShipmentOrderGroup`은 PCB 물류 화면도 재사용.

**PCB 트랙 (2026-06-11):**
- `src/views/PcbShipmentTracking.vue` — PCB 물류 페이지(라우트 `/pcb-shipment-tracking`). `ShipmentTracking`의 미러: 좌측은 PCB 발주서(`spPcbPartnerOrderDocs/_search`) 목록 — 관리자 견적건 그룹 / MD 입고→출고 그룹(게이팅 동일) / 협력사 플랫.
- `src/components/shipment/PcbShipmentDocBoard.vue` — 항목 배정 없는 단순 보드: 선적 생성(+출고수량 입력, "분할 선적 추가") + 선적 카드(출고수량 표시·삭제) + **`ShipmentPanel` 그대로 재사용**(forcedRole 전달).

**6단계 흐름(`PROTO_STATUSES`):** `선적 준비` → `선적 요청`(협력사) → `선적`(관리자) → `국내도착`(협력사) → `통관`(관리자) → `완료`(관리자).
- 각 단계의 **주체**(`actorForStatus`)와 **입력 필드**(`fieldsForTransition`)가 함수로 정의된다: 선적 요청=출고예정일·Invoice·Case ID 사용(협력사), 선적=실선적일·Tracking No·AWB·Case ID(관리자). `국내도착` 이후엔 AWB/Invoice를 양쪽이 교체 가능(`canEditArrivalFiles`).

## Talks To

- **검색 서버 API** (`VITE_SEARCH_SERVER_URL`, `authFetch` 경유):
  - `GET /api/spPartnerOrders/_searchWithPartnerOrders` — 좌측 발주서 목록(발주 내역과 공유). 진행 status는 `shipments[].status`로 집계.
  - `GET /api/spPartnerOrders/{docId}/shipments` — **보드 조회**: 발주항목(배정 상태) + 선적별 진행.
  - `POST /api/spPartnerOrders/{docId}/shipments` — 선택 항목을 배정한 **선적 생성**(상태 '선적 준비').
  - `PUT /api/spShipments/{id}/progress` — **진행 저장**(상태/필드/이력/첨부). 배정은 안 건드림. **BOM/PCB 공용**(shipmentId 전역 유일).
  - `PUT /api/spShipments/{id}/items` — **배정 편집**(항목 집합 재설정 + 출고수량). BOM 전용.
  - `DELETE /api/spShipments/{id}` — 선적 삭제. BOM/PCB 공용(배정 항목 미배정 복귀는 BOM 선적일 때만).
  - `GET/POST /api/spPcbPartnerOrderDocs/{id}/shipments` — **PCB 보드 조회/선적 생성**(order_type='PCB', 발주서 소유권 검증 있음) → [PCB 협력사 흐름](pcb-partner-order.md)
- **파일 서버** (`VITE_FILE_SERVER_URL`): AWB/Invoice 실제 업로드(`POST /api/uploadFileByAnonymous`, `serviceType='bom_shipment'`) 후 `pathToken` 보관, 다운로드는 `GET /api/host/{pathToken}`. → [서비스 & API](services-api.md)
- **백엔드(별도 repo `samplepcb_xpse`)**: 위 엔드포인트는 `SpShipmentResource`/`SpShipmentService`가 처리하며, 선적은 `sp_shipment`, 배정은 `sp_partner_order_item.shipment_id`, 첨부는 `sp_file(ref_type='shipment')`에 저장.

## API Surface

**shipmentService.ts (선적 API + 매핑):**
- `getShipmentBoard(docId)` → `ShipmentBoard { items: BoardItem[], shipments: ProtoData[] }`
- `createShipment(docId, assignedItemIds)` → `ProtoData` (신규 선적)
- `saveShipmentProgress(shipmentId, data)` → `ProtoData` (진행 저장)
- `reassignShipmentItems(shipmentId, assignedItemIds, shipQty?)` → `ProtoData`
- `deleteShipment(shipmentId)` → `void`
- `getPcbShipmentBoard(docId)` → `ProtoData[]` / `createPcbShipment(docId, shipQty?)` → `ProtoData` — PCB 보드(항목 없음)
- DTO ↔ ProtoData 매핑(날짜 `YYYY-MM-DD`↔ISO, FileRef↔ProtoFile)을 이 계층이 담당 — PCB 함수도 같은 변환기 공유.

**Shipment.types.ts (상태머신):**
- `PROTO_STATUSES`, `PROTO_DEFAULT_STATUS('선적 준비')`, `nextStatusOf`, `actorForStatus`, `fieldsForTransition`, `statusIndex`, `canEditArrivalFiles`, `createDefaultProtoData`.

## Data

**ProtoData(선적 1건 진행):** `id(선적 ID)`, `status`, `shipDate(출고예정일)`, `shippedAt(실선적일)`, `caseIdRequired/caseId`, `trackingNo`, `airWaybillFile/invoiceFile(ProtoFile|null)`, `memo`, `history(ProtoHistoryEntry[])`, `updatedAt/updatedBy(ADMIN|PARTNER)`, `assignedItemIds(number[])`.

**ProtoFile:** `name, size, at, by(ADMIN|PARTNER), pathToken, uploadFileName` — 실제 바이트는 파일서버, pathToken만 보관.

**BoardItem(배정 단위):** `orderItemId, estimateItemId, partName, manufacturerName, qty, shipmentId(null=미배정), shipQty(출고수량 기록용)`.

- 배정 저장 위치: 발주항목(`SpPartnerOrderItem`)의 `shipment_id`(항목 → 0/1 선적). `ship_qty`는 기록용 INT(잔량 추적 안 함).
- 목록 진행 status는 별도 저장 없이 검색 응답의 `shipments[].status`에서 집계(완료 N/전체).
- **`sp_shipment.order_type`** VARCHAR(10) NOT NULL DEFAULT 'BOM' — `partner_order_document_id`가 가리키는 테이블 구분('BOM'=sp_partner_order_document, 'PCB'=sp_pcb_partner_order_document). **두 테이블 id가 충돌할 수 있어 docId 기반 조회는 반드시 orderType과 함께**(`findByOrderTypeAndPartnerOrderDocumentId*` 계열). `sp_shipment.ship_qty` INT NULL — PCB 분할 선적 출고수량(BOM은 POI.ship_qty 사용, 본 컬럼 미사용). 마이그레이션 `alter_sp_shipment_order_type.sql`.

## Key Decisions

- **프론트 주도 상태머신:** 단계 전이·필수값·역할(단계 주체) 검증을 프론트가 수행하고, 백엔드는 검증 없이 영속화만 한다(엔드포인트는 `@JwtAuth` 인증만). 단순함을 위한 의도된 결정.
- **발주서당 N선적(항목 단위 분할):** 한 발주서를 여러 선적으로 쪼개 항목을 나눠 배정. 흔한 경우는 "전체로 선적 생성" 1클릭으로 단일 선적 흐름 유지.
- **저장 시 단일 선적 in-place 패치:** 진행 저장 후 보드 전체를 reload 하지 않고 해당 선적만 교체(`@saved` → `onShipmentSaved`). 형제 카드의 미저장 입력(memo/전이폼)이 사라지지 않게.
- **파일은 외부 파일서버 anonymous 업로드:** `serviceType='bom_shipment'`로 분리(기존 BOM 발주 `'bom'`과 격리). 백엔드는 메타데이터(pathToken)만 `sp_file`로 보관, 진행 저장 시 변경분만 동기화(diff 기반).
- **출고수량은 기록용:** `ship_qty`는 "이 선적에서 몇 개 출고" 메모성 숫자. 한 항목은 한 선적에만 — **수량 분할(잔량 2차 선적)은 미지원**.
- **명칭 통일 / 목업 정리:** 구 `ShipmentProto*`(localStorage 목업)를 `Shipment*` 실페이지로 통일하고 `/shipment-proto` 라우트·"선적 목업" 메뉴 제거. → [라우팅 & 인증](routing-auth.md)
- **마스터딜러 두 트랙 + 발주서별 역할 자동 전환:** 마스터딜러는 `mb_no=나 OR parent_mb_no=나`로 자기 발주서(관리자와의 건)와 하위 발주서(협력사와의 건)를 함께 본다. 선택한 발주서의 `parent_mb_no === 내 mb_no`이면 ADMIN, 아니면 PARTNER로 `forcedRole`을 정해 단계 권한이 자동으로 뒤바뀐다(`ShipmentTracking`→`ShipmentDocBoard`→`ShipmentPanel`). 식별은 `g5_member.mb_1='MASTER_DEALER'`(`masterDealerMbNo` 스코프). → [마스터딜러](master-dealer.md)·[역할 기반 접근](../concepts/role-based-access.md)
- **마스터딜러 주문건 그룹화(입고→출고):** 두 트랙이 한 리스트에 섞여 헷갈리던 것을 itId 단위로 묶어 `① 하위에서 받기(입고)` → `② 관리자에 보내기(출고)`로 분리. 입고 전건 완료 전엔 출고 섹션을 흐리게 + 안내(소프트 게이팅, 클릭은 허용). 관리자/협력사 화면은 평면 목록 유지. PCB 물류 화면도 동일 그룹/게이팅을 미러.
- **PCB 공용화는 구분 컬럼 + 보드 분리로 (2026-06-11):** 별도 선적 테이블을 만들지 않고 `order_type` 컬럼으로 BOM/PCB를 구분 — 진행 머신(상태/이력/첨부/패널)은 무수정 공용, 항목 배정 계층만 PCB에서 생략(보드 전용 화면·엔드포인트 분리). PCB 출고수량은 POI가 없으므로 선적 행에 직접 기록.

## Gotchas

- **백엔드 역할 인가 없음:** mutation에 역할/단계주체 검증이 없어, 클라이언트가 우회하면 협력사가 관리자 단계를 진행하거나 남의 발주서를 조작할 수 있다(프론트 신뢰 결정). 강화하려면 서버 `actorForStatus` 검증 필요.
- **교차 세션 파일 lost-update:** `sp_shipment`에 `@Version`이 없어, 관리자·협력사가 같은 선적을 동시 편집하며 한쪽이 파일을 올린 직후 다른 쪽이 오래된 스냅샷으로 저장하면 첨부를 덮어쓸 수 있다(diff 동기화로 churn·단일사용자 유실은 제거됨).
- **날짜 타임존:** `shipDate/shippedAt`은 프론트 `YYYY-MM-DD` ↔ 백엔드 `Date(ISO)` 변환(`new Date(d+'T00:00:00')`). 같은 타임존 내 왕복은 안전하나 경계 주의.
- **출고수량 비우기:** 배정 편집에서 빈칸은 `null`로 전송돼야 지워진다(체크 유지 시). 항목을 미배정으로 빼면 `ship_qty`는 자동 클리어.
- **진행 도메인 타입의 `Proto*` 접두:** `ProtoData`/`ProtoFile`/`ProtoRole` 등 이름은 목업 시절 잔재이며 현재는 실데이터 타입이다.
- **목록 API 공유:** `_searchWithPartnerOrders`는 [발주 관리](purchase-orders.md)와 공유하므로 `shipments[]` DTO 변경은 하위호환(필드 추가만) 유지 필요. 마스터딜러용으로 `PartnerOrderDTO.parentMbNo`가 추가됐다(역할 판정용).
- **마스터딜러 역할 검증도 프론트 한정:** `forcedRole`은 화면 표시/단계 권한만 바꾼다. 백엔드는 여전히 인증만 하므로(위 "백엔드 역할 인가 없음"과 동일), 두 트랙 격리는 쿼리(`mb_no`/`parent_mb_no`)로만 강제된다.
- **orderType 필터 누락 = 교차 오염:** BOM/PCB 발주서 id가 겹칠 수 있으므로 `sp_shipment`를 docId로 조회하는 코드는 전부 orderType 필터가 필수다. 신규 조회 추가 시 `findByOrderTypeAnd...` 계열만 쓸 것(구 메서드는 제거됨). 선적 단건(shipmentId) 기준 연산만 타입 무관.
- **PCB 선적 첨부 serviceType:** PCB도 `uploadShipmentFile`(serviceType='bom_shipment')을 그대로 공유한다 — 파일서버 분류상 BOM 선적과 같은 버킷.

## Sources

- `src/views/ShipmentTracking.vue`
- `src/views/PcbShipmentTracking.vue`
- `src/views/Shipment.types.ts`
- `src/views/ShipmentTracking.types.ts`
- `src/components/shipment/ShipmentListRowItem.vue`
- `src/components/shipment/ShipmentDocBoard.vue`
- `src/components/shipment/PcbShipmentDocBoard.vue`
- `src/components/shipment/ShipmentPanel.vue`
- `src/services/shipmentService.ts`
- `src/services/uploadService.ts`
- (백엔드 `samplepcb_xpse`) `SpShipment`, `SpShipmentRepository`, `SpShipmentService`, `alter_sp_shipment_order_type.sql`
