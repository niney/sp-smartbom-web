# 물류/선적

## Purpose

협력사 발주서(partnerOrderDocument) 단위의 선적/물류 진행을 6단계 흐름으로 추적하는 모듈이다. 한 발주서를 **여러 선적으로 분할**하고 발주 항목을 골라 배정할 수 있으며(항목 단위), 각 선적이 독립적으로 단계를 진행한다. 관리자(ADMIN)와 협력사(PARTNER)가 **번갈아** 단계를 진행하는 협업 흐름이 핵심이고, 단계별로 Air Waybill / Invoice 첨부와 Tracking No·Case ID 등을 수집한다. 메뉴 "물류/선적"(`/shipment-tracking`)으로 두 역할 모두 접근한다.

> 이 모듈은 localStorage 기반 목업(구 `ShipmentProto*`)에서 출발해 백엔드 연동 실페이지로 승격됐고, 이후 발주서당 N선적(항목 분할)으로 확장됐다.

2026-06-11부터 진행 머신이 **PCB 발주서에도 공용**된다: `sp_shipment.order_type`('BOM'/'PCB')으로 발주서 종류를 구분하고, 진행 저장/삭제 API와 `ShipmentPanel`은 무수정 재사용, 목록/보드만 PCB 전용 화면(`/pcb-shipment-tracking`)이 따로 있다.

**2026-06-20부터 PCB 물류 단위가 발주서 1건 → "선적 그룹"으로 승격**됐다(`PcbShipmentDocBoard`→`PcbShipmentGroupBoard`). 현업이 여러 견적건을 모아 한 번에 선적(컨테이너 하나·인보이스 하나·통관 한 번)하므로, 물류 단위를 주문(발주서)에서 분리해 같은 leg(sender→receiver)의 발주서들을 묶는다. 진행 6단계·`ShipmentPanel`은 그대로 공용이고, **그룹 선적 1건당 상업송장(인보이스) 자동 생성기**(`InvoiceEditorModal`)가 추가됐다. BOM은 여전히 발주서 단위(향후 같은 패턴 확장 여지). 정본 doc: `doc/shipment-group.md`·`doc/invoice-generator.md`. → [PCB 협력사 흐름](pcb-partner-order.md)·[BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)

## Architecture

**주요 파일:**
- `src/views/ShipmentTracking.vue` — 메인 페이지(라우트 `/shipment-tracking`). 좌측: 발주서 목록(진행 집계 배지), 우측: 선택 발주서의 `ShipmentDocBoard`. 검색(q, 관리자만 partnerMbNo). **마스터딜러는 좌측이 주문건(itId) 단위 그룹**으로 바뀐다(① 하위에서 받기=입고 → ② 관리자에 보내기=출고).
- `src/components/shipment/ShipmentListRowItem.vue` — 좌측 목록 행 컴포넌트(`flat`/`grouped` 모드). 평면 목록(관리자/협력사)과 마스터딜러 그룹 목록이 행 마크업을 공유.
- `src/components/shipment/ShipmentDocBoard.vue` — 발주서 1건의 **선적 보드**(BOM): ① 미배정 항목(체크박스 + "전체로/선택으로 선적 생성"), ② 선적 카드 N개(인라인 배정 피커·"→ 선적 #X" steal 배지·출고수량 입력·삭제), 각 카드에 진행 패널. prop `forcedRole`을 받아 `ShipmentPanel`에 전달.
- `src/components/shipment/ShipmentPanel.vue` — 선적 1건의 **6단계 진행 패널**(스텝퍼, 내 차례/대기, 전이 폼, 파일 첨부/교체, 메모, 변경 이력). prop `shipment: ProtoData`로 받고 저장은 shipmentId 기준. prop `enableInvoiceGen`(그룹 선적 보내는측)이면 invoiceFile 자리에 "🧾 인보이스 생성" 버튼 → `InvoiceEditorModal`(아래).
- `src/views/Shipment.types.ts` — 진행 도메인 타입과 **상태머신 로직**(상태 enum, 전이 규칙, 단계 주체, 단계별 입력 필드). `ProtoData.shipQty`(PCB 분할 선적 기록용, BOM 미사용) 포함.
- `src/views/ShipmentTracking.types.ts` — 좌측 목록/검색(`_searchWithPartnerOrders`) 응답 DTO. `ShipmentListRow`/`MasterDealerGroup`/`ShipmentOrderGroup`은 BOM 물류 화면 전용(PCB는 그룹 모델로 분기).

**PCB 트랙 — 선적 그룹 (2026-06-20, 구 per-doc 보드 대체):**
- `src/views/PcbShipmentTracking.vue` — PCB 물류 페이지(라우트 `/pcb-shipment-tracking`). 좌측: **미배치 풀**(보내는측이 그룹에 안 담은 발주서, 체크 → 그룹 생성) + **선적 그룹 목록**(MD=출고/입고 두 트랙 분리, 협력사/관리자=평면). 우측: 선택 그룹의 `PcbShipmentGroupBoard`. 그룹 생성 시 받는측(`parentMbNo`)이 같은 발주서만 한 그룹으로 묶이도록 클라이언트 가드.
- `src/components/shipment/PcbShipmentGroupBoard.vue` (신규) — 그룹 보드: ① 미배정 발주서 풀(전체로/선택으로 선적 생성), ② 선적 카드 N개(배정 발주서 칩·✕ 미배정·선적 삭제) + 각 카드에 **`ShipmentPanel` 그대로 재사용**(forcedRole·enableInvoiceGen 전달). 구조 작업(선적 생성/배정/삭제)은 **보내는측(`canManage`)만**. 역할: `forcedRole = (관리자 || receiver===나) ? ADMIN(받는측) : PARTNER(보내는측)`.
- 구 `src/components/shipment/PcbShipmentDocBoard.vue`(발주서별 per-doc 보드) **삭제**, `getPcbShipmentBoard`/`createPcbShipment` 제거.

**상업송장(인보이스) 생성기 (2026-06-20):**
- `src/components/shipment/InvoiceEditorModal.vue` (신규) — 그룹 선적 1건당 1장. 그룹 안 그 선적에 배정된 견적건들로 송장을 자동 채우고(SHIPPER·품목·금액), HS CODE·중량·발송인 주소만 사용자가 편집한 뒤 **엑셀(백엔드 POI) 또는 PDF(미리보기 DOM `html2canvas-pro`+`jspdf` 캡처)**로 만들어 파일서버 업로드 → `generated` 이벤트로 `ProtoFile` 전달. `ShipmentPanel`이 `defineAsyncComponent`+`v-if`로 지연 로딩(jspdf/html2canvas 코드 스플릿). 미리보기는 인라인 hex 스타일 흰 문서(Tailwind `oklch` 회피·html2canvas 안정). 자세히는 [PCB 협력사 흐름](pcb-partner-order.md)·doc `invoice-generator.md`.

**6단계 흐름(`PROTO_STATUSES`):** `선적 준비` → `선적 요청`(협력사) → `선적`(관리자) → `국내도착`(협력사) → `통관`(관리자) → `완료`(관리자).
- 각 단계의 **주체**(`actorForStatus`)와 **입력 필드**(`fieldsForTransition`)가 함수로 정의된다: 선적 요청=출고예정일·Invoice·Case ID 사용(협력사), 선적=실선적일·Tracking No·AWB·Case ID(관리자). `국내도착` 이후엔 AWB/Invoice를 양쪽이 교체 가능(`canEditArrivalFiles`).

## Talks To

- **검색 서버 API** (`VITE_SEARCH_SERVER_URL`, `authFetch` 경유):
  - `GET /api/spPartnerOrders/_searchWithPartnerOrders` — 좌측 발주서 목록(BOM, 발주 내역과 공유). 진행 status는 `shipments[].status`로 집계.
  - `GET /api/spPartnerOrders/{docId}/shipments` — **BOM 보드 조회**: 발주항목(배정 상태) + 선적별 진행.
  - `POST /api/spPartnerOrders/{docId}/shipments` — 선택 항목을 배정한 **BOM 선적 생성**(상태 '선적 준비').
  - `PUT /api/spShipments/{id}/progress` — **진행 저장**(상태/필드/이력/첨부). 배정은 안 건드림. **BOM/PCB 공용**(shipmentId 전역 유일).
  - `PUT /api/spShipments/{id}/items` — **배정 편집**(항목 집합 재설정 + 출고수량). BOM 전용.
  - `DELETE /api/spShipments/{id}` — 선적 삭제. BOM/PCB 공용(배정 항목 미배정 복귀는 BOM 선적일 때만).
  - `/api/spShipmentGroups/*` — **PCB 선적 그룹**(목록·미배치 풀·생성·보드·멤버 추가/제거·그룹 선적 생성/배정/삭제). 6단계 진행은 위 `/spShipments/{id}/progress`를 그대로 재사용. 구조 작업은 보내는측만 → [PCB 협력사 흐름](pcb-partner-order.md)
  - `GET/POST/PUT /api/spShipments/{id}/invoice/{draft,save,xlsx}` — **상업송장 생성기**(자동 채움 초안 / 편집본 저장 / 엑셀 바이트). 보내는측 전용.
  - ~~`GET/POST /api/spPcbPartnerOrderDocs/{id}/shipments`~~ — PCB per-doc 보드/선적 생성은 **제거됨**(그룹 모델로 전환).
- **파일 서버** (`VITE_FILE_SERVER_URL`): AWB/Invoice 실제 업로드(`POST /api/uploadFileByAnonymous`, `serviceType='bom_shipment'`) 후 `pathToken` 보관, 다운로드는 `GET /api/host/{pathToken}`. 인보이스 생성기가 만든 엑셀/PDF도 같은 경로로 첨부. → [서비스 & API](services-api.md)
- **백엔드(별도 repo `samplepcb_xpse`)**: 위 엔드포인트는 `SpShipmentResource`/`SpShipmentService`(개별 선적)·`SpShipmentGroupResource`/`SpShipmentGroupService`(PCB 그룹)·`SpShipmentInvoiceResource`/`SpShipmentInvoiceService`(송장)가 처리한다. 선적은 `sp_shipment`, BOM 배정은 `sp_partner_order_item.shipment_id`, PCB 그룹 배정은 `sp_pcb_partner_order_document.shipment_id`, 첨부는 `sp_file(ref_type='shipment')`, 송장 편집본은 `sp_shipment.invoice_data`(JSON).

## API Surface

**shipmentService.ts (선적 API + 매핑):**
- `getShipmentBoard(docId)` → `ShipmentBoard { items: BoardItem[], shipments: ProtoData[] }` (BOM)
- `createShipment(docId, assignedItemIds)` → `ProtoData` (BOM 신규 선적)
- `saveShipmentProgress(shipmentId, data)` → `ProtoData` (진행 저장, BOM/PCB 공용)
- `reassignShipmentItems(shipmentId, assignedItemIds, shipQty?)` → `ProtoData` (BOM 항목 배정)
- `deleteShipment(shipmentId)` → `void` (BOM/PCB 공용)
- **선적 그룹(PCB):** `getShipmentGroups(orderType='PCB')` / `getShipmentPool(orderType)` / `createShipmentGroup(docIds, title?, orderType)` / `getShipmentGroupBoard(groupId)` → `ShipmentGroupBoard { group, docs, shipments }` / `addGroupOrders(groupId, docIds)` / `removeGroupOrder(groupId, docId)` / `deleteShipmentGroup(groupId)` / `createGroupShipment(groupId, docIds)` / `reassignGroupShipmentDocs(shipmentId, docIds)`(steal-aware) / `deleteGroupShipment(shipmentId)`.
- **인보이스 생성기:** `getInvoiceDraft(shipmentId)` → `Invoice`(저장본 우선·없으면 자동 조립) / `saveInvoiceDraft(shipmentId, inv)` / `renderInvoiceXlsx(shipmentId, inv)` → `Blob`.
- DTO ↔ ProtoData 매핑(날짜 `YYYY-MM-DD`↔ISO, FileRef↔ProtoFile)을 이 계층이 담당 — 그룹/송장 함수도 같은 변환기 공유. PCB per-doc 함수(`getPcbShipmentBoard`/`createPcbShipment`)는 **제거됨**.

**Shipment.types.ts (상태머신):**
- `PROTO_STATUSES`, `PROTO_DEFAULT_STATUS('선적 준비')`, `nextStatusOf`, `actorForStatus`, `fieldsForTransition`, `statusIndex`, `canEditArrivalFiles`, `createDefaultProtoData`.

## Data

**ProtoData(선적 1건 진행):** `id(선적 ID)`, `status`, `shipDate(출고예정일)`, `shippedAt(실선적일)`, `caseIdRequired/caseId`, `trackingNo`, `airWaybillFile/invoiceFile(ProtoFile|null)`, `memo`, `history(ProtoHistoryEntry[])`, `updatedAt/updatedBy(ADMIN|PARTNER)`, `assignedItemIds(number[])`. PCB 그룹 선적에선 `assignedItemIds`가 **배정된 발주서 ID 집합**으로 의미가 바뀐다(항목 ID 아님).

**ProtoFile:** `name, size, at, by(ADMIN|PARTNER), pathToken, uploadFileName` — 실제 바이트는 파일서버, pathToken만 보관.

**BoardItem(BOM 배정 단위):** `orderItemId, estimateItemId, partName, manufacturerName, qty, shipmentId(null=미배정), shipQty(출고수량 기록용)`.

**ShipmentGroup / ShipmentGroupBoard(PCB):** 그룹 = `(orderType, senderMbNo, receiverMbNo)` leg + `title`/`memo` + 집계(`memberCount`/`assignedCount`/`shipmentCount`/`doneCount`/`status`). 보드 = `{ group, docs: PcbPartnerOrderDoc[](멤버, shipmentId=배정 선적), shipments: ProtoData[] }`.

**Invoice / InvoiceItem:** 송장 편집 모델(SHIPPER/CONSIGNEE/메타/품목 N행/합계). `InvoiceItem { description, hsCode, qty(텍스트 허용 '500PCS'), currency, unitValue, totalValue }`. 자동 조립은 총액(`orderPriceOriginal`) 기준, 단가=총액÷수량 역산. 편집 시 `단가×수량`으로 행 금액 재계산.

- BOM 배정 저장 위치: 발주항목(`SpPartnerOrderItem`)의 `shipment_id`(항목 → 0/1 선적). `ship_qty`는 기록용 INT(잔량 추적 안 함).
- 목록 진행 status는 별도 저장 없이 검색 응답의 `shipments[].status`/그룹 집계에서 파생(완료 N/전체).
- **`sp_shipment.order_type`** VARCHAR(10) NOT NULL DEFAULT 'BOM' — `partner_order_document_id`가 가리키는 테이블 구분('BOM'=sp_partner_order_document, 'PCB'=sp_pcb_partner_order_document). **두 테이블 id가 충돌할 수 있어 docId 기반 조회는 반드시 orderType과 함께**. `sp_shipment.ship_qty` INT NULL — PCB 분할 선적 출고수량(BOM은 POI.ship_qty 사용).
- **`sp_shipment_group`(신규, MyISAM):** `id, order_type('PCB'|'BOM'), sender_mb_no, receiver_mb_no(0=관리자), title, memo, write/modify`. 그룹 1—N 발주서(멤버십)·그룹 1—N 선적·**선적 1—N 발주서(배정)**.
- **`sp_pcb_partner_order_document` +2 컬럼:** `shipment_group_id`(멤버십, NULL=미배치 풀), `shipment_id`(배정, NULL=그룹에 담겼으나 선적 미배정).
- **`sp_shipment` +1 컬럼·완화:** `shipment_group_id`(그룹 선적), `partner_order_document_id`→**NULL 허용**(그룹 선적은 다건 발주서 포괄·단일 doc 무의미).
- **`sp_shipment.invoice_data`(TEXT):** 송장 편집본 JSON 영속화(`getDraft`가 저장본 우선 반환).
- 마이그레이션(수동 SQL): `alter_sp_shipment_order_type.sql`, `create_sp_shipment_group.sql`, `alter_sp_pcb_partner_order_document_shipment_group.sql`, `alter_sp_shipment_shipment_group.sql`, `alter_sp_shipment_invoice_data.sql`.

## Key Decisions

- **프론트 주도 상태머신:** 단계 전이·필수값·역할(단계 주체) 검증을 프론트가 수행하고, 백엔드는 검증 없이 영속화만 한다(엔드포인트는 `@JwtAuth` 인증만). 단순함을 위한 의도된 결정.
- **발주서당 N선적(항목 단위 분할):** BOM은 한 발주서를 여러 선적으로 쪼개 항목을 나눠 배정. 흔한 경우는 "전체로 선적 생성" 1클릭으로 단일 선적 흐름 유지.
- **PCB 물류 단위 = 선적 그룹(2026-06-20):** PCB 물류 단위를 발주서 1건에서 "선적 그룹"(같은 sender→receiver leg의 발주서 묶음)으로 승격. 단건도 "그룹of1"로 단일 경로 유지(미배치 풀에서 1건 골라 생성). 한 발주서=한 그룹, 부분/분할은 그룹 내 선적 N개로(발주서 단위 배정). 그룹은 집계+작업 단위이고 6단계 진행은 그룹 안 물리 선적이 보유 — 진행 머신·`ShipmentPanel`은 무수정 재사용. BOM은 per-doc 유지(향후 확장 여지). → [BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)
- **그룹의 (sender, receiver) = parent_mb_no 축 재사용:** 묶이는 발주서는 모두 `(mb_no=sender, parent_mb_no=receiver)`가 같아야 한다 — 기존 마스터딜러 두 트랙·격리와 정확히 같은 축. 그룹 목록 격리: 관리자=`receiver_mb_no=0`, 협력사=`sender_mb_no=나`, MD=`sender=나 OR receiver=나`(두 트랙). 구조 작업은 보내는측만, 받는측·관리자는 진행만. → [마스터딜러 중개 구조](../concepts/master-dealer-intermediation.md)
- **인보이스 자동 생성기(2026-06-20):** 그룹 선적 1건당 1장, 품목=그 선적에 배정된 견적건. 견적건 데이터로 자동 채우고 HS CODE·중량·발송인 주소만 직접 입력. 엑셀은 백엔드 POI(xlsx는 Excel이 CJK 렌더), PDF는 미리보기 DOM을 브라우저 폰트로 `html2canvas-pro`+`jspdf` 캡처 — 두 경로 모두 기존 `invoiceFile` 슬롯에 첨부. 저장본 우선(`getDraft`가 `invoice_data` 있으면 그대로 — 사용자 편집 우선).
- **저장 시 단일 선적 in-place 패치:** 진행 저장 후 보드 전체를 reload 하지 않고 해당 선적만 교체(`@saved` → `onShipmentSaved`). 형제 카드의 미저장 입력(memo/전이폼)·배정이 사라지지 않게.
- **파일은 외부 파일서버 anonymous 업로드:** `serviceType='bom_shipment'`로 분리(기존 BOM 발주 `'bom'`과 격리). 백엔드는 메타데이터(pathToken)만 `sp_file`로 보관, 진행 저장 시 변경분만 동기화(diff 기반).
- **명칭 통일 / 목업 정리:** 구 `ShipmentProto*`(localStorage 목업)를 `Shipment*` 실페이지로 통일하고 `/shipment-proto` 라우트·"선적 목업" 메뉴 제거. → [라우팅 & 인증](routing-auth.md)
- **마스터딜러 두 트랙 + 발주서별 역할 자동 전환:** 마스터딜러는 `mb_no=나 OR parent_mb_no=나`로 자기 발주서(관리자와의 건)와 하위 발주서(협력사와의 건)를 함께 본다. BOM은 선택 발주서의 `parent_mb_no === 내 mb_no`이면 ADMIN, 아니면 PARTNER로 `forcedRole`을 정하고, PCB 그룹은 `receiver===나`면 ADMIN(받는측)·`sender===나`면 PARTNER(보내는측)로 정한다. 식별은 `g5_member.mb_1='MASTER_DEALER'`. → [마스터딜러](master-dealer.md)·[역할 기반 접근](../concepts/role-based-access.md)
- **마스터딜러 주문건 그룹화(입고→출고):** BOM은 두 트랙을 itId 단위로 묶어 `① 하위에서 받기(입고)` → `② 관리자에 보내기(출고)`로 분리(소프트 게이팅). PCB 그룹은 좌측에서 MD 출고/입고를 두 섹션으로 나눠 표시하되, **입고→출고 게이팅은 현재 소프트 미적용**(그룹이 여러 견적건을 가로질러 itId 기준 게이팅이 모호 — 필요 시 주문 체인 기반 추가).
- **PCB 공용화는 구분 컬럼 + 화면 분리로 (2026-06-11):** 별도 선적 테이블을 만들지 않고 `order_type` 컬럼으로 BOM/PCB를 구분 — 진행 머신(상태/이력/첨부/패널)은 무수정 공용, 배정 계층만 PCB 전용(보드 화면·엔드포인트 분리).

## Gotchas

- **백엔드 역할 인가 없음:** mutation에 역할/단계주체 검증이 없어, 클라이언트가 우회하면 협력사가 관리자 단계를 진행하거나 남의 발주서를 조작할 수 있다(프론트 신뢰 결정). 강화하려면 서버 `actorForStatus` 검증 필요. 그룹 구조 작업(생성/배정/삭제)은 백엔드 `SpShipmentGroupService`가 보내는측 검증(`requireSender`류)을 일부 수행한다.
- **교차 세션 파일 lost-update:** `sp_shipment`에 `@Version`이 없어, 관리자·협력사가 같은 선적을 동시 편집하며 한쪽이 파일을 올린 직후 다른 쪽이 오래된 스냅샷으로 저장하면 첨부를 덮어쓸 수 있다(diff 동기화로 churn·단일사용자 유실은 제거됨).
- **날짜 타임존:** `shipDate/shippedAt`은 프론트 `YYYY-MM-DD` ↔ 백엔드 `Date(ISO)` 변환(`new Date(d+'T00:00:00')`). 같은 타임존 내 왕복은 안전하나 경계 주의.
- **진행 도메인 타입의 `Proto*` 접두:** `ProtoData`/`ProtoFile`/`ProtoRole` 등 이름은 목업 시절 잔재이며 현재는 실데이터 타입이다.
- **목록 API 공유:** `_searchWithPartnerOrders`는 [발주 관리](purchase-orders.md)와 공유하므로 `shipments[]` DTO 변경은 하위호환(필드 추가만) 유지 필요. 마스터딜러용으로 `PartnerOrderDTO.parentMbNo`가 추가됐다(역할 판정용).
- **마스터딜러 역할 검증도 프론트 한정:** `forcedRole`은 화면 표시/단계 권한만 바꾼다. 백엔드는 여전히 인증만 하므로, 두 트랙 격리는 쿼리(`sender_mb_no`/`receiver_mb_no`/`parent_mb_no`)로만 강제된다.
- **orderType 필터 누락 = 교차 오염:** BOM/PCB 발주서 id가 겹칠 수 있으므로 `sp_shipment`를 docId로 조회하는 코드는 전부 orderType 필터가 필수다. 선적 단건(shipmentId) 기준 연산만 타입 무관. PCB 그룹 선적은 `partner_order_document_id`가 NULL이라 docId 역참조가 애초에 안 된다(배정은 `doc.shipment_id`로만).
- **PCB per-doc 선적 제거(리워크):** `getPcbShipmentBoard`/`createPcbShipment`와 백엔드 `GET/POST /api/spPcbPartnerOrderDocs/{id}/shipments`가 사라졌다 — PCB 선적은 그룹 경유만. 발주 취소/삭제 cascade는 `shipmentGroupService.detachDocs`로 그룹/빈 선적을 정리하고, 발주서 선적 집계(`enrichShipmentCounts`)·생산완료 되돌리기 가드는 `doc.shipment_id` 기준으로 바뀌었다.
- **그룹 묶음 = 같은 leg 강제:** 미배치 풀에서 그룹 생성 시 `parentMbNo`(받는측)가 다른 발주서를 섞으면 프론트가 거부("받는측이 같은 발주서만"). 백엔드도 같은 leg·미배치를 재검증.
- **인보이스 저장본이 자동조립을 가린다:** `getInvoiceDraft`는 저장된 `invoice_data`가 있으면 그대로 반환한다 — 선적 배정이 바뀐 뒤 다시 자동 조립하려면 저장본을 비워야 한다(향후 "재조립" 버튼 여지).
- **인보이스 PDF는 oklch 회피:** 미리보기 DOM은 Tailwind `oklch` 색을 쓰면 `html2canvas`가 깨지므로 인라인 hex 스타일 흰 문서로 그린다. CJK는 브라우저 폰트로 캡처(엑셀은 Excel이 렌더하므로 폰트 임베딩 불필요).
- **PCB 선적 첨부 serviceType:** PCB도 `uploadShipmentFile`(serviceType='bom_shipment')을 그대로 공유한다 — 파일서버 분류상 BOM 선적과 같은 버킷. 인보이스 생성기 산출물도 동일.
- **마이그레이션·재시작 필수:** 엔티티가 새 컬럼(`shipment_group_id`/`shipment_id`/`invoice_data` + `partner_order_document_id` NULL 허용)을 참조하므로 SQL 수동 적용 후 백엔드 재시작이 필요하다. `partner_order_document_id` NULL 완화는 ddl-auto가 안 바꿀 수 있어 SQL 권장.

## Sources

- `src/views/ShipmentTracking.vue`
- `src/views/PcbShipmentTracking.vue`
- `src/views/Shipment.types.ts`
- `src/views/ShipmentTracking.types.ts`
- `src/components/shipment/ShipmentListRowItem.vue`
- `src/components/shipment/ShipmentDocBoard.vue`
- `src/components/shipment/PcbShipmentGroupBoard.vue`
- `src/components/shipment/ShipmentPanel.vue`
- `src/components/shipment/InvoiceEditorModal.vue`
- `src/services/shipmentService.ts`
- `src/services/uploadService.ts`
- `src/types/pcbPartnerOrderDoc.ts` (`shipmentGroupId`/`shipmentId`)
- `doc/shipment-group.md`, `doc/invoice-generator.md`, `doc/master-dealer-shipment.md`
- (백엔드 `samplepcb_xpse`) `SpShipment`, `SpShipmentRepository`, `SpShipmentService`, `SpShipmentGroup`, `SpShipmentGroupRepository`, `SpShipmentGroupService`/`Resource`, `SpInvoiceDTO`, `SpShipmentInvoiceService`/`Resource`, `SpInvoiceXlsxRenderer`
- (마이그레이션) `alter_sp_shipment_order_type.sql`, `create_sp_shipment_group.sql`, `alter_sp_pcb_partner_order_document_shipment_group.sql`, `alter_sp_shipment_shipment_group.sql`, `alter_sp_shipment_invoice_data.sql`
