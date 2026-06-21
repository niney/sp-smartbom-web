# PCB 배송 목적지 — 발주 시 직송 도착지 선택 (PCB)

PCB 발주 시 **배송 목적지 국가(선택)** 를 지정하면, 협력사가 마스터딜러를 거치지 않고 그 국가로 **직송**한다.
지정하지 않으면 **레거시 동작**(MD 경유 입고/출고, 관리자 직발주는 협력사→관리자 수취)을 그대로 한다.
선적 그룹은 [shipment-group.md](./shipment-group.md), 인보이스는 [invoice-generator.md](./invoice-generator.md) 참조.

## 1. 핵심 모델 — 목적지는 "직송 스위치"

| 목적지 | 동작 | 그룹 `receiver_mb_no` | 선적 모드 |
|--------|------|------------------------|-----------|
| **미지정(NULL)** | **레거시** — MD 재발주면 입고/출고 두 트랙, 관리자 직발주면 협력사→관리자 | `parent_mb_no` (MD or 0) | 협력사 ↔ parent 국가 |
| **지정(KR/CN/VN)** | **직송** — 협력사가 목적지로 바로, MD는 중계만 | `0` (관리자) | 협력사 ↔ 목적지 |

- 예: MD(중국)→협력사(중국) 발주에서 **목적지=한국 지정** → 협력사가 관리자(한국)로 직송, MD는 중계.
- 같은 발주에서 **목적지 미지정** → 기존처럼 협력사→MD 입고, MD→관리자 출고.
- **기본값 = 지정 안 함** → 안 건드리면 기존 동작 100% 보존.
- 물건은 항상 "발주받은 협력사"가 보낸다(발송=협력사). 목적지는 발주자/parent 와 무관한 독립 도착지.

### 2단 중개 상속 (관리자→MD→하위)

관리자가 상위(관리자→MD) 발주에 목적지를 **지정하면** MD 의 하위 발주는 그 값을 **강제 상속**(MD 드롭다운
잠금, 🔒 관리자 지정). 관리자가 **미지정**이면 MD 가 자유 선택. **발주 시점 상속** — 상위 목적지를 나중에
바꿔도 기존 하위 발주는 갱신하지 않는다(재발주 시 반영). 백엔드 `create` 가 `findByItIdAndMbNoAndParentMbNo(itId, parentMbNo, 0)`
로 상위 목적지를 조회해 강제. 프론트 `PcbOrderModal.lockedDestination` prop 으로 잠금 표시.

## 2. 데이터 모델

```
sp_pcb_partner_order_document  + destination_country VARCHAR(2) NULL DEFAULT NULL  -- 선택(직송 스위치). NULL=레거시
sp_shipment_group              + destination_country VARCHAR(2) NULL                -- createGroup 시 박제(직송=목적지, 레거시=NULL)
```
- 마이그레이션(수동 적용 + 백엔드 재시작): `alter_sp_pcb_pod_destination_country.sql`,
  `alter_sp_shipment_group_destination_country.sql`. **백필 없음**(기존 발주서 NULL=레거시).

## 3. 백엔드

| 위치 | 변경 |
|------|------|
| `SpShipmentGroupService.createGroup`/`addOrders` | 목적지 지정=`receiver 0`(직송)·같은 목적지, 미지정=`receiver parent`(레거시)·같은 parent. **직송/레거시 혼합 거부** |
| `SpShipmentGroupService.resolveShipmentMode` | 그룹 목적지 있으면 협력사↔목적지, 없으면 협력사↔receiver(레거시 fallback) |
| `PcbDestinationAddress`(enum) | 국가별(KR/CN/VN) 거점 주소. KR=기존 SamplePCB, CN/VN=임의값 |
| `SpShipmentInvoiceService.assemble` | 목적지 지정 그룹=그 거점 자동 채움 / 미지정=**레거시(관리자=SamplePCB / MD=회사명)**. `countryOfOrigin`=협력사 국가 |
| `SpPcbPartnerOrderDocumentService.create` | `destinationCountry` 저장 — 전달값 또는 NULL(미지정). **MD 재발주는 상위(관리자→MD) 목적지 지정 시 강제 상속** |
| DTO | Create/Doc/Group DTO 에 `destinationCountry` |

## 4. MD 물류 — 입고/출고(레거시) + 직송 건 중계

- **레거시(목적지 미지정)**: MD 는 기존처럼 **입고/출고 두 트랙** 진행(`findTwoTrack`, receiver=MD). 메뉴 'PCB 입고'/'PCB 출고' 유지.
- **직송(목적지 지정)**: `receiver=0` 이라 MD 는 그룹 sender/receiver 가 아니다 → **중계 뷰(읽기전용)** 로만 열람.
  - 백엔드: `GET /api/spShipmentGroups/relay`(MD 전용) → `listRelayGroups`(parent=나 발주서가 담긴 그룹).
    `canAccess` 에 parent 기반 열람 허용(`existsByShipmentGroupIdAndParentMbNo`).
  - 프론트: `PcbShipmentTracking` `relay` prop(읽기전용·평면·풀 없음), `PcbShipmentGroupBoard`·`ShipmentPanel` `readonly` prop.
    라우트 `/pcb-shipment-relay`, SideNav 'PCB 중계 물류'(MD).

## 5. 프론트 발주/표시

- `PcbOrderModal`: 목적지 드롭다운 **[지정 안 함(기본) / 🇰🇷한국 / 🇨🇳중국 / 🇻🇳베트남]** + `showDestination` prop. payload `destinationCountry`(빈=미지정).
- `PcbReviewDetail`/`PcbPurchaseOrderDetail`: submit destination 전달, `initial` prefill(빈=지정 안 함).
- `ShipmentPanel`: 국내(택배) 모드에 목적지 거점 "받는 곳" 표시(`DESTINATION_ADDRESSES`, 백엔드와 동기화).
- `PcbPurchaseOrderDetail`: 메타 카드 목적지 칩(`destinationLabelOf`, NULL=지정 안 함).

## 6. 후속

- MD 발주 시 목적지 숨김(`showDestination=false`): `PcbReviewDetail` 발주 대상 MD 판별 정보 없어 보류(무해).
- 발주 목록/검토현황/그룹보드 목적지 칩(상세에만), `sp_address` 주소록 승급, VND 통화.
