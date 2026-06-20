# 선적 그룹 — 여러 견적건을 한 물류 단위로 (PCB)

물류/선적의 단위를 **발주서(POD) 1건 → 선적 그룹**으로 승격한 구조. 현업이 여러 견적건을
모아 한 번에 선적(컨테이너 하나·인보이스 하나·통관 한 번)하므로, 물류 단위를 주문(발주서)에서
분리한다. 현재 **PCB** 적용(`order_type='PCB'`), BOM 은 향후 같은 패턴으로 확장 가능.

기본 물류 6단계는 [shipment.md](./shipment.md), 마스터딜러 두 트랙 개요는
[master-dealer-shipment.md](./master-dealer-shipment.md) 참조. 본 문서가 그룹 모델의 정본.

> 그룹 선적의 **상업송장(인보이스) 자동 생성기**(견적건 데이터 자동 채움 → 편집 → 엑셀/PDF → invoiceFile 첨부)는
> [invoice-generator.md](./invoice-generator.md) 참조.

---

## 1. 핵심 개념 — 그룹 = (sender, receiver)

선적 그룹 = **같은 물류 leg(보내는측 `sender_mb_no` → 받는측 `receiver_mb_no`)를 공유하는
발주서들의 묶음**. 묶이는 발주서들은 모두 `(mb_no=sender, parent_mb_no=receiver)`가 같아야 한다.
이게 기존 `parent_mb_no` 격리/마스터딜러 두 트랙과 정확히 같은 축으로 돈다.

| 그룹 | sender / receiver | 묶이는 발주서 |
|------|-------------------|---------------|
| 협력사 → 관리자 | 협력사 / 0 | `mb_no=협력사, parent=0` |
| 하위 → 마스터딜러 (**입고**) | 하위 / MD | `mb_no=하위, parent=MD` |
| 마스터딜러 → 관리자 (**출고**) | MD / 0 | `mb_no=MD, parent=0` |

- 6단계 진행(선적 준비→요청→선적→국내도착→통관→완료)은 그룹에 속한 **물리 선적(`sp_shipment`)**
  1~N건이 보유하고, 그룹은 **집계 + 작업 단위**다. 그룹 상태는 멤버 선적에서 파생.
- PCB 는 발주항목(POI)이 없어 **발주서 자체가 배정 단위**다(BOM 의 항목 역할을 발주서가 함).

## 2. 데이터 모델

```
sp_shipment_group (신규)
  id, order_type('PCB'|'BOM'), sender_mb_no, receiver_mb_no(0=관리자), title, memo, write/modify

sp_pcb_partner_order_document (+2 컬럼)
  + shipment_group_id  -- 멤버십 (NULL=미배치 풀)
  + shipment_id        -- 배정 (NULL=그룹에 담겼으나 선적 미배정)

sp_shipment (+1 컬럼, 완화)
  + shipment_group_id              -- 그룹 선적
  partner_order_document_id → NULL 허용  -- 그룹 선적은 다건 발주서 포괄(단일 doc 무의미)
```

- 마이그레이션(수동 적용): `create_sp_shipment_group.sql`,
  `alter_sp_pcb_partner_order_document_shipment_group.sql`, `alter_sp_shipment_shipment_group.sql`.
- `sp_shipment_group` 은 MyISAM(`sp_pcb_partner_order_document` 와 동일 규약, 무롤백). DB FK 없음.
- 관계: 그룹 1—N 발주서(멤버십), 그룹 1—N 선적, **선적 1—N 발주서(배정, `doc.shipment_id`)**.

## 3. 백엔드

### 엔티티/리포
- `SpShipmentGroup` + `SpShipmentGroupRepository`(관리자=receiver0 / 협력사=sender / MD=두 트랙 `findTwoTrack`).
- `SpPcbPartnerOrderDocument` + `shipmentGroupId`/`shipmentId`. `SpShipment` + `shipmentGroupId`,
  `partnerOrderDocumentId` nullable. `SpPcbPartnerOrderDocDTO` + `shipmentGroupId`/`shipmentId`.

### 서비스 — `SpShipmentGroupService`
- `createGroup(orderType, senderMbNo, docIds, title)` — 같은 leg·미배치 검증 후 그룹 생성 + 멤버 세팅.
- `listGroups` / `listPool`(미배치, `mb_no=나`) / `getBoard`(그룹+멤버 발주서+선적별 진행).
- `addOrders` / `removeOrder` / `deleteGroup`(선적 없을 때만) — 보내는측 전용.
- `createShipment(groupId, docIds)` / `reassignShipmentDocs` / `deleteShipment` — 보내는측 전용.
  선적 행/진행은 `SpShipmentService.createGroupShipment`/`listProgressByGroup` 재사용, 배정은
  `doc.shipment_id`. steal-aware.
- `detachDocs(docs)` — PcbDocService 취소/삭제 cascade 에서 호출, 그룹/빈 선적 정리(순환 의존 회피).

### API — `SpShipmentGroupResource` `/api/spShipmentGroups`
| 메서드·경로 | 용도 |
|-------------|------|
| `GET /_search?orderType=` | 그룹 목록(격리) |
| `GET /pool?orderType=` | 미배치 풀(보내는측) |
| `POST /` | 그룹 생성 |
| `GET /{groupId}` | 그룹 보드 |
| `POST /{groupId}/orders` · `DELETE /{groupId}/orders/{docId}` | 멤버 추가/제거 |
| `DELETE /{groupId}` | 그룹 삭제 |
| `POST /{groupId}/shipments` | 그룹 선적 생성(배정) |
| `PUT /shipments/{shipmentId}/docs` | 선적 배정 편집 |
| `DELETE /shipments/{shipmentId}` | 선적 삭제 |
- 6단계 진행 저장은 기존 `PUT /api/spShipments/{id}/progress` **그대로 재사용**.
- 구조 작업(생성·배정·삭제)은 **보내는측(sender)** 만. 관리자/받는측은 진행만.

### 격리 (그룹 목록)
| 역할 | 필터 |
|------|------|
| 관리자 | `receiver_mb_no = 0` |
| 협력사 | `sender_mb_no = 나` |
| 마스터딜러 | `sender_mb_no = 나 OR receiver_mb_no = 나` (두 트랙) |

### per-doc 선적 제거 (리워크)
PCB 선적이 그룹 기반으로 바뀌며 발주서별 per-doc 선적은 제거/전환:
- `SpPcbPartnerOrderDocResource` 의 `GET/POST /{id}/shipments` **제거**,
  `SpPcbPartnerOrderDocumentService.getShipments/createShipment` **제거**.
- `enrichShipmentCounts` → `doc.shipment_id`의 선적 상태로 집계, 생산완료 되돌리기 가드 →
  `doc.shipment_id != null`, 취소/삭제 cascade → `shipmentGroupService.detachDocs`.

## 4. 프론트

- `services/shipmentService.ts` — 그룹 API + 타입(`ShipmentGroup`, `ShipmentGroupBoard`).
  6단계 진행은 기존 `saveShipmentProgress`(`/spShipments/{id}/progress`) 재사용.
- `views/PcbShipmentTracking.vue` — 좌: **미배치 풀(그룹 생성)** + **그룹 목록**(MD=출고/입고 두 트랙,
  협력사/관리자=평면), 우: 그룹 보드.
- `components/shipment/PcbShipmentGroupBoard.vue` (신규) — 미배정 발주서 풀 → 선적 생성(전체/선택),
  선적별 배정 칩(✕ 미배정)·삭제, 선적별 `ShipmentPanel`(6단계). 보내는측만 구조 작업.
  - **역할**: `forcedRole = (관리자 || receiver===나) ? 'ADMIN'(받는측) : 'PARTNER'(보내는측)`.
  - `PcbPartnerOrderDoc` + `shipmentGroupId`/`shipmentId`.
- 구 `PcbShipmentDocBoard.vue`(per-doc 보드) **삭제**, `getPcbShipmentBoard`/`createPcbShipment` 제거.

## 5. 결정/가정 (도입 시)
1. **단건도 그룹of1** — 모든 물류는 그룹 경유(단일 경로). 단건은 미배치 풀에서 1건 골라 생성.
2. **한 발주서 = 한 그룹** — 부분/분할은 그룹 내 선적 N개로(발주서 배정). 발주서를 여러 그룹에 쪼개기는 미지원.
3. **그룹=프로세스 단위** — 6단계는 그룹 안 물리 선적이 보유, 한 그룹에 1~N 선적.
4. **보내는측 수동 번들** — sender 가 미배치 풀에서 골라 그룹 생성.
5. MD 입고→출고 게이팅은 현재 **소프트 미적용**(그룹이 여러 견적건을 가로질러 itId 기준 게이팅이 모호).
   필요 시 주문 체인 기반으로 추가.

## 6. 운영 주의
- 마이그레이션 SQL **수동 적용 필수**(엔티티가 새 컬럼 참조). `sp_shipment.partner_order_document_id`
  NULL 허용 변경은 ddl-auto 가 안 바꿀 수 있어 SQL 적용 권장.
- 백엔드 코드 변경 후 **재시작 필요**. 검증: 백엔드 `gradlew compileJava`, 프론트 `vue-tsc -b`.
