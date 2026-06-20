# 마스터딜러 — 물류 두 트랙 (6단계)

마스터딜러는 선적을 **두 트랙**으로 각각 진행한다. 발주서별로 마스터딜러의 역할이 반대로 전환된다.
물류 기본 구조는 [shipment.md](./shipment.md), 개요는 [master-dealer.md](./master-dealer.md).

> **PCB 는 선적 그룹 모델로 전환됨** — 여러 견적건을 한 물류 단위(선적 그룹)로 묶어 진행한다.
> 두 트랙은 "그룹의 sender/receiver"로 표현된다(받는측=나 → 입고/관리자측, 보내는측=나 → 출고/협력사측).
> 정본: [shipment-group.md](./shipment-group.md). 아래 본문은 **BOM(발주서 단위)** 의 두 트랙을 설명한다.

---

## 1. 두 트랙 개념

| 발주서(POD) | 마스터딜러의 위치 | 마스터딜러 역할 |
|-------------|-------------------|-----------------|
| 자기 POD (`mb_no=나`, `parent_mb_no=0`) | 관리자가 마스터딜러에게 낸 발주 | **협력사 역할** (선적요청·국내도착) |
| 하위 POD (`parent_mb_no=나`, `mb_no=하위협력사`) | 마스터딜러가 하위에게 낸 발주 | **관리자 역할** (선적·통관·완료) |

- 두 트랙을 한 화면(물류/선적)에서 각각 진행한다.

## 2. 백엔드 — 두 트랙 격리 + `parentMbNo` 노출

### 마스터딜러 식별 + 스코프 설정 (`SpPartnerOrderResource.searchWithPartnerOrders`)

```java
if (principal.getMbLevel() != 10) {
    searchParam.setPartnerMbNo(principal.getMbNo());
    if (isMasterDealer(principal.getMbNo())) {          // g5_member.mb_1 == 'MASTER_DEALER'
        searchParam.setMasterDealerMbNo(principal.getMbNo());
    }
}
```

- `isMasterDealer(mbNo)` = `memberRepository.findById((int)mbNo).map(m -> "MASTER_DEALER".equals(m.getMb1()))` (`G5MemberRepository` 주입).
- `SpEstimateSearchParam.masterDealerMbNo`(신규, hidden) — 설정 시 두 트랙 조회.

### 격리 쿼리 (`findEstimateListWithPartnerOrders`)

```java
if (masterDealerMbNo != null) {            // 마스터딜러: mb_no=나 OR parent=나
    orderWhere.and(pod.mbNo.eq(md).or(pod.parentMbNo.eq(md)));
} else if (partnerMbNo != null) {          // 협력사: mb_no=나
    orderWhere.and(pod.mbNo.eq(partnerMbNo));
} else {                                   // 관리자: parent=0
    orderWhere.and(pod.parentMbNo.eq(0));
}
```

### `parentMbNo` 응답 노출 (`SpEstimateListDTO.PartnerOrderDTO`)

- `PartnerOrderDTO`에 `parentMbNo`(int) 필드 추가 — `BeanUtils.copyProperties(pod, dto)`로 자동 복사.
- 프론트가 이 값으로 발주서별 역할을 판정한다.

## 3. 프론트 — 발주서별 역할 자동 전환

### mb_no 확보

- `useCurrentUser`에 `mbNo` 추가(`UserInfo.mbNo`, JWT `mb_no`).

### `ShipmentTracking.vue`

```ts
const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')
const select = (r: ShipmentListRow) => {
  selectedId.value = r.partnerOrderId
  if (isMasterDealer.value && user.value?.mbNo != null) {
    // 하위 POD(parent=나) → ADMIN, 자기 POD(mb_no=나, parent=0) → PARTNER
    selectedForcedRole.value = r.parentMbNo === user.value.mbNo ? 'ADMIN' : 'PARTNER'
  } else {
    selectedForcedRole.value = undefined
  }
}
```

- `ShipmentListRow`에 `mbNo`, `parentMbNo` 추가(목록 rows에서 `po.mbNo`/`po.parentMbNo`).
- `PartnerOrderWithShipments`(타입)에 `parentMbNo` 추가.

### 역할 전달 체인

```
ShipmentTracking ──:forced-role──▶ ShipmentDocBoard ──:forced-role──▶ ShipmentPanel
```

- `ShipmentDocBoard`: prop `forcedRole?: ProtoRole` → `ShipmentPanel`로 전달.
- `ShipmentPanel`: prop `forcedRole?: ProtoRole`,
  ```ts
  const myRole = computed<ProtoRole>(() => props.forcedRole ?? (role.value === 'ADMIN' ? 'ADMIN' : 'PARTNER'))
  ```
- 즉 선택한 발주서 트랙에 따라 마스터딜러의 선적 단계 권한(요청/도착 vs 선적/통관/완료)이 자동으로 바뀐다.

## 4. 파일 요약

| 레이어 | 파일 | 변경 |
|--------|------|------|
| 백엔드 | `SpPartnerOrderResource` | `G5MemberRepository` 주입, `isMasterDealer`, 마스터딜러 스코프 설정 |
| 백엔드 | `SpEstimateSearchParam` | `masterDealerMbNo`(hidden) |
| 백엔드 | `SpEstimateDocumentRepositoryImpl` | 발주 목록 두 트랙 격리 |
| 백엔드 | `SpEstimateListDTO.PartnerOrderDTO` | `parentMbNo` 노출 |
| 프론트 | `useCurrentUser`/`auth.ts` | `UserInfo.mbNo` |
| 프론트 | `ShipmentTracking.vue` + `.types.ts` | row에 mbNo/parentMbNo, 역할 계산, forced-role 전달 |
| 프론트 | `ShipmentDocBoard.vue` / `ShipmentPanel.vue` | `forcedRole` prop, `myRole` 동적 |
