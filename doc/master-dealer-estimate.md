# 마스터딜러 — 견적 계층 (1~4단계 + 후속)

역할 분리, 소속 매핑, 견적 `parent_mb_no` 계층, 하위 비교·선정·마진, 마스터딜러 RFQ 상세 화면까지.
DB 스키마는 [master-dealer-data.md](./master-dealer-data.md), 개요는 [master-dealer.md](./master-dealer.md) 참조.

---

## 1단계. 역할 분리 (`MASTER_DEALER`)

| 파일 | 변경 |
|------|------|
| `src/types/auth.ts` | `UserRole`에 `'MASTER_DEALER'` 추가. `deriveRole()`: `member_type==='MASTER_DEALER'` → `MASTER_DEALER`(ADMIN 매핑에서 분리). `ROLE_DEFAULT_ROUTE.MASTER_DEALER = '/rfq-history'` |
| `src/composables/useCurrentUser.ts` | `UserInfo.mbNo` 추가 — JWT `mb_no`/`mbNo`를 `pickNumber`로 로드(물류 역할 전환에 사용) |
| `src/router/index.ts` | `requiredRoles`에 `MASTER_DEALER` 추가(RFQ 내역/상세, 발주 내역 group, 물류/선적). `rfq-history/:id`·`purchase-order-history/:itId`는 역할별 동적 컴포넌트 분기 |
| `src/components/SideNav.vue` | RFQ 내역·발주 내역·물류/선적 메뉴 roles에 `MASTER_DEALER`. "설정 > 마스터딜러 소속"(ADMIN 전용) 추가 |
| `src/main.ts` | `faSitemap` 아이콘 등록(소속 메뉴) |

- 마스터딜러는 협력사 화면(`RfqHistoryPartner` 등)을 일부 재사용하고, 상세는 전용 컴포넌트로 분기한다.

---

## 2단계. 소속 매핑 (`sp_master_dealer_partner`)

### 백엔드 API — `SpMasterDealerPartnerResource` (`/api/masterDealerPartners`)

| 메서드 | 경로 | 반환/본문 | 용도 |
|--------|------|-----------|------|
| GET | `/masterDealers` | `List<MemberSummaryDTO>` | `g5_member.mb_1='MASTER_DEALER'` 회원 목록(관리자 소속 화면 후보) |
| GET | `?masterDealerMbNo=` | `List<SpMasterDealerPartner>` | 특정 마스터딜러의 소속 매핑 |
| GET | `/myPartners` | `List<Integer>` | 로그인 마스터딜러의 하위 협력사 mb_no[] (`@AuthenticationPrincipal`) |
| POST | `/` | `{masterDealerMbNo, partnerMbNo}` → `SpMasterDealerPartner` | 소속 추가(중복이면 기존 반환) |
| DELETE | `/{id}` | — | 소속 해제 |

- 서비스 `SpMasterDealerPartnerService`: `listMasterDealers()`(=`memberRepository.findByMb1("MASTER_DEALER")` → `MemberSummaryDTO`), `listByMasterDealer`, `listPartnerMbNos`(하위 mb_no[]), `add`, `remove`.
- `MemberSummaryDTO` 필드: `mbNo, mbName, mbEmail, mbPartnerAuth, mb2, mb14`.
- 리포지토리: `SpMasterDealerPartnerRepository`(`findByMasterDealerMbNo`/`findByPartnerMbNo`/`existsByMasterDealerMbNoAndPartnerMbNo`), `G5MemberRepository.findByMb1`.

### 프론트 — `src/views/MasterDealerPartners.vue` (ADMIN 전용)

- 좌: 마스터딜러 목록(`/masterDealers`) 선택 / 우: 선택 딜러의 소속 협력사 + 미소속 후보(그누보드 `/api/partner?w=rpl`) 검색·추가·해제.
- 라우트 `master-dealer-partners`(ADMIN). 협력사 후보 `mb_no`로 매핑 조인.

---

## 3단계. 견적 계층 — `parent_mb_no` 기록 + 격리

### 요청 주체별 parent 기록

견적요청 생성 시 요청 주체의 mb_no를 `parent_mb_no`로 기록한다.

| 컨트롤러/메서드 | parent 결정 |
|-----------------|-------------|
| `SpEstimateResource.createPartnerEstimateItem` (`POST /api/spEstimates/{estimateItemId}/partnerEstimateItems`) | `resolveParentMbNo(principal)` |
| `SpPartnerEstimateResource.create` (`POST /api/spPartnerEstimates`) | `resolveParentMbNo(principal)` |
| `SpPartnerEstimateResource.createBatch` (`POST /api/spPartnerEstimates/_batch`) | `resolveParentMbNo(principal)` |

```java
// 관리자(mbLevel=10)=0(직접), 그 외(마스터딜러)=본인 mb_no(하위 재요청)
private static int resolveParentMbNo(JwtUserPrincipal principal) {
    return principal.getMbLevel() == 10 ? 0 : (int) principal.getMbNo();
}
```

- 서비스 시그니처에 `parentMbNo` 전달: `createPartnerEstimateItem(itemId, dto, parentMbNo)` → `createPartnerOrder(dto, parentMbNo)` → `createPartnerOrderBatch(dtos, parentMbNo)`.
- `upsertPartnerDoc(doc, mbNo, parentMbNo, now)` — PED를 `(estimate_document, mb_no, parent_mb_no)` 단위로 upsert. 신규 시 `setParentMbNo`.
- `ensureRequiredPartners`: 필수 협력사는 `parent=0`(상수 `PARENT_ADMIN=0`).

### 격리 쿼리

| 위치 | 변경 |
|------|------|
| `SpEstimateService.getEstimateDocDetailForAllPartners` (견적 비교탭) | `findByEstimateDocumentId` → `findByEstimateDocumentIdAndParentMbNo(id, 0)` — 관리자는 직접요청(parent=0=직접 협력사+마스터딜러)만 |
| `SpEstimateService.getEstimateDocDetailForPartner` / `updateEstimateDocForPartner` (estimate_document 기준) | `findByEstimateDocumentIdAndMbNo(id, mbNo)` → `...AndParentMbNo(id, mbNo, 0)` — 비유니크 회피 |
| `SpEstimateDocumentRepositoryImpl.findEstimateListWithPartners` (RFQ 내역 목록) | `partnerMbNo != null` → `ped.mbNo=X` / else(관리자) → `ped.parentMbNo=0` |

- 리포지토리 신규: `SpPartnerEstimateDocumentRepository.findByEstimateDocumentIdAndMbNoAndParentMbNo`, `findByEstimateDocumentIdAndParentMbNo`.
- 마스터딜러 RFQ 내역은 `RfqHistoryPartner` 재사용(자기 PED, `mb_no=나`). 행 클릭 → `RfqDetailMaster`.

---

## 4단계. 하위 비교·선정·마진 (백엔드 API)

### `SpPartnerEstimateResource` (`/api/spPartnerEstimates/masterDealer`)

| 메서드 | 경로 | 반환/본문 |
|--------|------|-----------|
| GET | `/masterDealer/{masterPedId}/subs` | `List<SpPartnerEstimateDocDetailDTO>` — 같은 견적서에서 `parent_mb_no=나`인 하위 협력사 견적 상세 |
| POST | `/masterDealer/{masterPedId}/select` | `List<MasterDealerSelectionDTO>` 본문 → `CCResult` |

- `MasterDealerSelectionDTO`: `estimateItemId`, `subPartnerEstimateItemId`(null=선정 해제), `marginRate`.

### `getEstimateDocDetailForMasterDealerSubs(masterPedId)`

- masterPed로 `docId`/`masterMbNo` 파악 → `findByEstimateDocumentIdAndParentMbNo(docId, masterMbNo)`로 하위 PED들 → 각 `buildEstimateDocDetail`.

### `saveMasterDealerSelection(masterPedId, selections)`

항목별로 마스터딜러 자기 PEI를 갱신하고, PED 요약값까지 채운다.

```java
for (MasterDealerSelectionDTO sel : selections) {
    // 마스터딜러 PEI = findByEstimateItemIdAndPartnerEstimateDocumentId(estimateItemId, masterPedId)
    // 선정 해제(subPartnerEstimateItemId == null): selectedSub/margin = null
    // 선정: sub(=findById) 가 parent_mb_no==masterMbNo 인지 검증
    //   masterPei.selectedSub = sub; marginRate = margin(없으면 0)
    //   masterPei.selectedPrice = applyMargin(sub.selectedPrice, margin)   // 박제
    //   PED 요약 누적: latest 납기(sub.deliveryDate), 최종가 합계(unitPrice×qty)
}
// 마스터딜러 PED.deliveryDate = latest, estimatePrice = 합계 → RFQ 내역 리스트 표시
```

#### `applyMargin(subSelectedPriceJson, marginRate)`

```java
SelectedPriceVO vo = parseSelectedPriceVo(subSelectedPriceJson);   // {unitPrice,breakQuantity,pkg,moq,stock,qty}
int newUnit = (int) Math.round(vo.unitPrice() * (1 + marginRate / 100.0));
// unitPrice만 교체한 새 JSON 반환(파싱 실패 시 원본)
```

#### PED 요약 갱신 (RFQ 내역 리스트 표시용)

- 리스트(`RfqHistoryPartner`)의 납기일=`partnerEstimates[0].deliveryDate`, 금액=`.estimatePrice`.
- 협력사는 `RfqDetail` 저장 시 latest 납기·합계를 PED에 채우지만, 마스터딜러 선정에는 그 단계가 없어 비었던 것 → `saveMasterDealerSelection`에서 함께 갱신(커밋 `12fd4e8`).

### 선정/마진 복원 (재로드 시)

- `buildEstimateDocDetail`이 이미 모은 `peiIds`로 PEI를 조회해 ItemDTO에 채움:
  - `SpPartnerEstimateDocDetailDTO.ItemDTO.selectedSubPartnerEstimateItemId` = `pei.selectedSub.id`
  - `.marginRate` = `pei.marginRate`
- 프론트는 이 값으로 라디오/마진을 복원(커밋 `c2fbee7` 백엔드, `84abc4e` 프론트).

---

## 4단계. 마스터딜러 RFQ 상세 화면 — `src/views/RfqDetailMaster.vue`

라우트: `rfq-history/:id`에서 `role==='MASTER_DEALER'` → `RfqDetailMaster`(그 외 `RfqDetail`). `id`=마스터딜러 자기 PED id.

### 데이터 (`fetchAll`)

| 호출 | 용도 |
|------|------|
| `GET /api/spPartnerEstimates/partnerEstimateDocuments/{id}` | 마스터딜러 자기 견적(관리자 요청 항목 + 복원용 selected_sub/margin) |
| `GET /api/spPartnerEstimates/masterDealer/{id}/subs` | 하위 협력사 견적들(비교 후보) |
| `GET /api/masterDealerPartners/myPartners` | 하위 협력사 mb_no[](견적요청 후보 제한) |

- `sel: { [estimateItemId]: { subPeiId, margin } }` — `detail.items[].selectedSubPartnerEstimateItemId`/`marginRate`로 **복원 초기화**.

### 화면 구성

- **부품별 카드** + 하위 협력사 **조건 비교표**(`candidatesOf`): 컬럼 = 선정 / 협력사 / 단가 / 수량 / 재고 / MOQ / D/C / 패키지 / 납기일.
  - 데이터 출처: `partnerSelectedPrice`(unitPrice/qty/stock/moq/pkg/breakQuantity) + `partnerDateCode`(D/C) + `partnerDeliveryDate`(납기).
  - **행 클릭 = 선정**(`pick`), 선정 행 indigo 배경 + 좌측 원형 체크 배지(`align-middle`로 수직 중앙).
  - **재고 < 요청수량**이면 재고 빨강 강조.
- 카드 헤더: **마진(%) 입력** + **최종 단가**(`finalUnit` = 선정 단가 ×(1+마진)).
- 헤더 우측: **상태 SelectBox**(협력사 견적접수/완료) + [하위 협력사 견적요청] + [저장].

### 액션

| 액션 | 호출 |
|------|------|
| 하위 협력사 견적요청 | `PartnerQuoteModal`(prop `allowedMbNos=myPartnerMbNos`) → `POST /api/spPartnerEstimates/_batch`(parent=마스터딜러 자동) |
| 저장 | `sel` → `POST /api/spPartnerEstimates/masterDealer/{id}/select` |
| 상태 변경 | `handleStatusChange` → `POST /api/spPartnerEstimates/partnerEstimateDocuments/{id}` `{mbNo, status}` (협력사 `RfqDetail`과 동일) |

- `PartnerQuoteModal`에 `allowedMbNos?: number[]` prop 추가 — 지정 시 후보를 그 mb_no로 제한(마스터딜러는 하위 협력사만).

### UI 개선 이력

- `dd9dea6`: 선정 표시를 옅은 틴트 → **채움(filled) 칩 + 체크**(다크모드 대비).
- `74d929d`: 칩 → **부품별 조건 비교표**(전체 조건 비교·행 선택).
- `8f5bd90`: 선정 배지 `inline-flex` baseline 어긋남 → `align-middle` **수직 중앙정렬**.

---

## 미구현 / 후속 과제

- **관리자 → 마스터딜러 견적요청 진입(BOM)**: `PartnerQuoteModal`에 `includeMasterDealers` prop이 추가되어 후보에
  `/api/masterDealerPartners/masterDealers`를 합쳐 노출하는 기능은 **구현됨**(PCB 작업 [master-dealer-pcb-estimate.md](./master-dealer-pcb-estimate.md) §4).
  - **PCB 관리자 화면(`PcbReviewDetail`)은 적용 완료**. **BOM 검토 화면(BomReview)의 관리자 모달은 아직 opt-in 안 함** —
    해당 모달에 `include-master-dealers`만 추가하면 BOM도 관리자→마스터딜러 견적요청이 가능해진다.
  - 대안(비권장): 그누보드에서 마스터딜러에 협력사 권한 부여.

> PCB 견적(RFQ) 단계의 마스터딜러 2단 중개는 [master-dealer-pcb-estimate.md](./master-dealer-pcb-estimate.md)에 별도 정리.
