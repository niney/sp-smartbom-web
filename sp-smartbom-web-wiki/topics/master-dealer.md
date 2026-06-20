# 마스터딜러 (MASTER_DEALER) 2단 중개

## Purpose

기존 견적/발주/물류는 **관리자 ↔ 협력사(들)** 의 1단 중개였다. 그 사이에 **마스터딜러** 계층을 넣어
**관리자 ↔ 마스터딜러 ↔ 하위 협력사(들)** 의 2단 중개로 확장한 모듈이다.

- 마스터딜러는 **양면적**이다: 관리자에겐 *협력사처럼* 견적/발주를 받고, 하위 협력사에겐 *관리자처럼* 보낸다.
- 관리자에게 회신하는 가격 = **하위 협력사 선정가 + 마스터딜러 마진(%)**.
- 협력사는 한 마스터딜러에 소속되며, 관리자가 협력사에 **직접 요청하는 기존 흐름도 병존**한다.
- `63ac4e6`(프론트) 이후 도입. 견적·발주·물류 3개 영역 전반에 동일한 3자 관계를 적용한다.
- 2026-06-11부터 **PCB 도메인에도 동일 패턴 적용**(처음엔 발주·물류 두 트랙만). 2026-06-15~19에 **PCB 견적(RFQ) 2단 중개·EQ 대신 진행·USD 통화 일치**까지 확장해 BOM과 영역 구성이 같아졌다 — 단 PCB는 flat 1행 모델이라 부품별 루프가 없어 더 단순하다. 2026-06-20엔 **PCB 물류가 선적 그룹 단위로 전환**돼 두 트랙이 "그룹의 sender(출고)/receiver(입고)"로 표현된다((sender,receiver) leg = parent_mb_no 축 그대로). PCB 견적 계층 전수는 doc `master-dealer-pcb-estimate.md`, 선적 그룹은 doc `shipment-group.md`. → [PCB 협력사 흐름](pcb-partner-order.md)

의존 주체: [RFQ](rfq.md)·[견적서](estimate.md)(견적 계층), [발주 관리](purchase-orders.md)(발주 계층),
[물류/선적](shipment.md)(두 트랙). 횡단 개념은 [마스터딜러 중개 구조](../concepts/master-dealer-intermediation.md)·
[역할 기반 접근](../concepts/role-based-access.md)·[가격 계층](../concepts/price-hierarchy.md)·[USD 다중통화 박제](../concepts/usd-currency-stamping.md).

## Architecture

**핵심 개념 — `parent_mb_no`(상위 주체):** 견적서(`sp_estimate_document`) 1건에 협력사 견적서(PED)가
여러 개 달리는 구조는 그대로 두고, PED/POD에 "누가 이 요청을 보냈는가"를 `parent_mb_no`로 표현한다.

```
sp_estimate_document (견적서)
├─ PED(mb_no=마스터딜러D, parent_mb_no=0)     ← 관리자가 D에게 요청
│    └─ PED(mb_no=협력사A, parent_mb_no=D)     ← D가 A에게 재요청
│    └─ PED(mb_no=협력사B, parent_mb_no=D)     ← D가 B에게 재요청
└─ PED(mb_no=협력사C, parent_mb_no=0)         ← 관리자가 C에게 직접요청(병존)
```

- `parent_mb_no = 0` → 관리자 직접 요청(센티넬, 기존 동작과 동일).
- `parent_mb_no = 마스터딜러 mb_no` → 그 마스터딜러가 하위에 보낸 요청.

**두 개의 레포에 걸친다:**

- 프론트 `sp-smartbom-web` (Vue 3 + TS) — 화면/라우팅/역할
- 백엔드 `samplepcb_xpse` (Spring Boot + JPA/QueryDSL + MySQL) — API/엔티티/격리 쿼리

**프론트 주요 파일:**

- `src/types/auth.ts` — `UserRole`에 `MASTER_DEALER`, `deriveRole()`, `ROLE_DEFAULT_ROUTE`
- `src/composables/useCurrentUser.ts` — `UserInfo.mbNo`(JWT `mb_no`)
- `src/router/index.ts` — `requiredRoles` + `rfq-history/:id`·`purchase-order-history/:itId` 역할별 동적 컴포넌트 분기
- `src/components/SideNav.vue` — 마스터딜러 메뉴 + "설정 > 마스터딜러 소속"(ADMIN 전용)
- `src/views/MasterDealerPartners.vue` — 관리자 소속 관리 화면
- `src/views/RfqDetailMaster.vue` — 마스터딜러 RFQ 상세(하위 비교표·선정·마진). `pedId`/`readonly` props로
  관리자 보기 모드 겸용
- `src/views/RfqDetail.vue` — 관리자 RFQ 상세. ADMIN이 마스터딜러 PED(`detail.masterDealer === true`) 진입 시
  `RfqDetailMaster :readonly`로 위임 렌더
- `src/views/PurchaseOrderDetailMaster.vue` — 마스터딜러 발주 상세
- `src/components/bom/PartnerQuoteModal.vue` — `allowedMbNos`(하위 후보 제한) + `includeMasterDealers`(관리자가 MD를 후보에 노출) prop
- `src/views/PcbRfqDetailMaster.vue` — **PCB 마스터딜러 RFQ 상세**(라우터 역할 분기): 하위 단일 비교표·라디오 선정·마진·최종 견적가, 하위 통화 승계. BOM `RfqDetailMaster`의 PCB 단순형(부품 루프 없음)
- `src/views/PcbPurchaseOrderDetail.vue` — PCB MD 수주건 하위 발주(견적 선정 자동 고정) + EQ 패널 위임
- `src/views/ShipmentTracking.vue` + `.types.ts` — 물류 주문건 그룹(입고→출고)
- `src/components/shipment/ShipmentListRowItem.vue` — 물류 목록 행
- `src/components/shipment/ShipmentDocBoard.vue`·`ShipmentPanel.vue` — `forcedRole` 역할 강제

**백엔드 주요 파일:**

- `SpMasterDealerPartner`(엔티티/리포/서비스/리소스), `G5MemberRepository.findByMb1`
- `SpPartnerEstimateDocument.java`·`SpPartnerEstimateItem.java`(parent/selected_sub/margin)
- `SpPartnerOrderDocument.java`·`SpPartnerOrderItem.java`(동일 패턴)
- `SpEstimateService.java`(`saveMasterDealerSelection`, `applyMargin`, `getMasterDealerOrderPrep`)
- `SpPartnerEstimateResource.java`·`SpPartnerOrderResource.java`(마스터딜러 API/식별)
- `SpEstimateDocumentRepositoryImpl.java`(격리 쿼리)

## Talks To

- **그누보드 `/api/partner`** — 협력사 후보 목록(소속 관리 화면의 미소속 후보 검색).
- **백엔드 견적/발주/물류 API** — 모두 `parent_mb_no` 인지 쿼리로 격리.
- **[물류/선적](shipment.md)의 `_searchWithPartnerOrders`** — 마스터딜러는 `masterDealerMbNo` 스코프로
  두 트랙(`mb_no=나 OR parent_mb_no=나`)을 함께 조회. 발주 관리와 공유하는 API라 변경 시 양쪽 하위호환 유지.
- **[가격 계층](../concepts/price-hierarchy.md)** — 마스터딜러 회신가 = 하위 선정가에 마진 적용 후 박제.

## API Surface

**소속 매핑 — `SpMasterDealerPartnerResource` (`/api/masterDealerPartners`):**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| GET | `/masterDealers` | `g5_member.mb_1='MASTER_DEALER'` 회원 목록(소속 화면 후보) |
| GET | `?masterDealerMbNo=` | 특정 마스터딜러의 소속 매핑 |
| GET | `/myPartners` | 로그인 마스터딜러의 하위 협력사 mb_no[] |
| GET | `/myPartnerSummaries` | 하위 협력사 회원 요약(회사명 포함) — PCB 재발주 대상 SelectBox용 |
| POST | `/` | 소속 추가(`{masterDealerMbNo, partnerMbNo}`) |
| DELETE | `/{id}` | 소속 해제 |

**견적 — `SpPartnerEstimateResource` (`/api/spPartnerEstimates/masterDealer`):**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| GET | `/masterDealer/{masterPedId}/subs` | 같은 견적서에서 `parent_mb_no=나`인 하위 협력사 견적 상세(비교 후보) |
| POST | `/masterDealer/{masterPedId}/select` | 하위 선정 + 마진 저장(`List<MasterDealerSelectionDTO>`) |

**발주 — `SpPartnerOrderResource`:**

| 메서드 | 경로 | 용도 |
|--------|------|------|
| GET | `/api/spPartnerOrders/masterDealer/orderPrep/{itId}` | 견적 선정 하위(`selected_sub`)+견적가를 발주 기본값으로 제공 |

- 견적요청/발주 생성 시 요청 주체별 parent 기록: `mbLevel == 10 ? 0 : (int) principal.getMbNo()`
  (`resolveParentMbNo`). `SpPartnerEstimateResource.create`/`createBatch`,
  `SpEstimateResource.createPartnerEstimateItem`, `SpPartnerOrderResource.createBatch`에 적용.

**PCB 견적 — `SpPcbPartnerOrderResource` (`/api/spPcbPartnerOrders`):** BOM과 같은 패턴의 PCB 단순형.

| 메서드 | 경로 | 용도 |
|--------|------|------|
| GET | `/masterDealer/{id}/subs` | MD 자기 RFQ 행 기준 `parent=나` 하위 견적(첨부 포함) |
| POST | `/masterDealer/{id}/select` | `{subPartnerOrderId, marginRate}` — `price=round(하위가×(1+마진))` 박제, USD면 통화/원본 승계. null=해제 |
| POST | `/request` | 관리자=parent 0, MD=parent 본인. MD는 자기 하위(`sp_master_dealer_partner`)에게만 요청 가능 검증 |

- PCB 발주서(`SpPcbPartnerOrderDocument`)는 EQ 진행 머신을 공유 — MD 경유 발주서는 하위 상태 미러, 생산은 하위+MD fallback / EQ 승인은 관리자만. → [PCB 협력사 흐름](pcb-partner-order.md), 전수는 doc `master-dealer-pcb-estimate.md`.

## Data

마이그레이션은 **수동 SQL**(Flyway 미사용), `samplepcb_xpse/src/main/resources/db/migration/`.
상세 스키마는 doc `master-dealer-data.md`.

**신규 테이블 `sp_master_dealer_partner`** (`create_sp_master_dealer_partner.sql`):
`id`, `master_dealer_mb_no`, `partner_mb_no`, `write_date`. UK `(master_dealer_mb_no, partner_mb_no)`,
협력사 역조회 인덱스 `idx_mdp_partner`. 스키마는 N:N 허용(현재 요구는 1소속).

**견적 계층** (`alter_sp_partner_estimate_masterdealer.sql`):
- PED `parent_mb_no INT NOT NULL DEFAULT 0` 추가. UK `(estimate_document_id, mb_no)` →
  `(estimate_document_id, mb_no, parent_mb_no)`.
- PEI `selected_sub_partner_estimate_item_id BIGINT NULL`(self-FK `fk_pei_selected_sub`),
  `margin_rate INT NULL`. 마스터딜러 PEI의 `selected_price`(관리자에게 보이는 값)는
  하위 선정 PEI.selected_price에 마진 적용 후 박제(JSON 재사용).

**발주 계층** (`alter_sp_partner_order_masterdealer.sql`, 견적과 동일 패턴):
- POD `parent_mb_no INT NOT NULL DEFAULT 0` + UK 재정의.
- POI `selected_sub_order_item_id`(self-FK `fk_poi_selected_sub`), `margin_rate` — **컬럼만** 마련(현
  발주 화면은 견적 `selected_sub` 연동으로 동작).

**읽기 측 영향**: 마스터딜러 선정 저장 시
`sp_partner_estimate_document.delivery_date`=하위 latest 납기,
`estimate_price`=최종가(마진 포함) 합계로 갱신(RFQ 내역 리스트 표시용).

**회원 식별**: 마스터딜러는 `g5_member.mb_1 = 'MASTER_DEALER'`(스키마 변경 없음, 기존 컬럼 사용).
프론트는 `EstimateDetail.masterDealer?: boolean`(`src/views/RfqHistory.types.ts`)로 이 플래그를 수신해
관리자 화면 분기에 사용한다.

## Key Decisions

- **NULL 대신 `0` 센티넬**: MySQL UNIQUE는 NULL 중복을 허용하므로, `parent_mb_no=0`을 "관리자 직접"으로
  써서 협력사당 직접요청 1건을 보장한다. UK에 `parent_mb_no`를 포함해 같은 협력사가 직접요청 PED와
  마스터딜러경유 PED를 동시에 가질 수 있게 한다.
- **마진 박제(JSON 저장)**: `applyMargin(subSelectedPriceJson, marginRate)`가 `unitPrice ×
  (1+margin/100)`로 마진 적용한 `selected_price` JSON을 마스터딜러 PEI에 저장. 관리자→마스터딜러
  가격(마진 포함)과 마스터딜러→하위 가격(마진 전)이 분리된다. [가격 계층](../concepts/price-hierarchy.md) 참조.
- **격리(가시성)**: 관리자는 `parent_mb_no=0`만, 협력사는 `mb_no=나`, 마스터딜러는 RFQ/견적은
  `mb_no=나`(자기 PED), **발주/물류 목록은 `mb_no=나 OR parent_mb_no=나`(두 트랙)**. 관리자는
  마스터딜러가 하위에 보낸 PED/POD를 보지 않는다.
- **물류 발주서별 역할 자동 전환**: 마스터딜러는 자기 POD(관리자와의 건)에선 협력사 역할, 하위 POD에선
  관리자 역할. 발주서 트랙에 따라 `forcedRole`로 선적 단계 권한이 뒤바뀐다. [물류/선적](shipment.md) 참조.
- **물류 화면 주문건 그룹화**: 두 트랙이 한 리스트에 섞여 헷갈리던 것을 itId 단위로 묶어
  `① 하위에서 받기(입고)` → `② 관리자에 보내기(출고)`로 분리. 입고 전건 완료 전엔 출고를 흐리게 +
  안내(소프트 게이팅, 클릭은 허용).
- **발주가 정책**: 마스터딜러가 하위에 내는 발주가 = 견적 하위 선정가 자동(수정 가능).
- **PCB 2단 중개 — 발주·물류 먼저(2026-06-11), 견적·EQ 나중(2026-06-15)**: 먼저 PCB 발주서(`sp_pcb_partner_order_document`)에 같은 `parent_mb_no` 0 센티넬·UK(it_id, mb_no, parent_mb_no)·격리 쿼리(관리자=0 / 협력사=본인 / MD=`mb_no=나 OR parent=나`)를 복제하고, 물류 두 트랙·입고→출고 게이팅·forcedRole을 `PcbShipmentTracking`이 미러했다. **이후 견적 단계도 2단 중개로 채웠다**(옛 "MD는 견적 단계에선 일반 협력사" 결정 정정): `sp_pcb_partner_order`에 `parent_mb_no`/`selected_sub_partner_order_id`/`margin_rate` 추가, MD 전용 화면 `PcbRfqDetailMaster`(라우터 역할 분기), 회신가=하위×(1+마진) 박제. PCB는 flat 1행이라 부품 루프가 없어 BOM `RfqDetailMaster`보다 단순. 발주는 **견적 선정 하위로 자동 고정**(`SelectedSubPrep` prefill, 옛 myPartnerSummaries 자유 드롭다운은 escape hatch로). → doc `master-dealer-pcb-estimate.md`, [PCB 협력사 흐름](pcb-partner-order.md)
- **PCB EQ 대신 진행 — 견적 1건=하위 1곳 (2026-06-15)**: PCB 발주서가 EQ 5단계 진행 머신을 가지면서, 관리자→MD(A)와 MD→하위(B)는 같은 견적건이지만 EQ/생산은 **하위 발주서 B에서만** 진행한다. A는 B 상태를 미러("마스터딜러 경유" 배지), MD는 다리(생산=하위 B.mb_no + MD `parent` fallback, EQ 승인=관리자만). 서버가 `getDetail`에서 `eqDocId`/`myEqRole`/`eqFallback`을 위임 계산해 관리자가 A 상세에서 B의 EQ 패널로 승인. `myTurnCount`: 관리자=EQ승인요청(미러 포함)/협력사=생산/MD=0. → [역할 기반 접근](../concepts/role-based-access.md)
- **관리자 하위 진행 가시화 — 화면 재사용(readonly 위임)** (`77bcb73`): 관리자가 RFQ 내역에서 마스터딜러
  협력사 PED를 클릭하면 별도 화면을 만들지 않고 `RfqDetail`이 `RfqDetailMaster`를 `:ped-id` + `:readonly`로
  위임 렌더한다. 하위 협력사 비교표·선정·마진을 그대로 보여주되 편집 UI(상태 변경 SelectBox, 견적요청/저장
  버튼, 행 선택, 마진 입력, `PartnerQuoteModal`)는 숨기거나 비활성화하고 `pick`/`save`/`handleStatusChange`
  등 액션에 readonly 가드를 둔다. "관리자는 하위 PED를 보지 않는다"는 격리 원칙은 **목록**에 유지되며,
  상세 진입 시에만 읽기 전용으로 하위 진행 상태를 노출하는 예외다.

## Gotchas

- **마이그레이션 SQL 적용 필수**: 엔티티가 새 컬럼을 참조하므로 미적용 시 부팅/쿼리 실패. SQL은 수동 적용
  (직접 DB 실행 금지, 파일만 만들어 안내).
- **마스터딜러 회원 지정**: `g5_member.mb_1 = 'MASTER_DEALER'`가 아니면 목록/식별에 잡히지 않는다.
- **백엔드 재시작 필요**: 실행 중 JVM은 옛 클래스를 들고 있어 `compileJava`만으로는 반영 안 됨.
- **관리자 → 마스터딜러 견적요청 진입 (PCB 해결·BOM opt-in 대기)**: `PartnerQuoteModal`에
  `includeMasterDealers` prop이 추가돼 후보에 `/api/masterDealerPartners/masterDealers`를 합쳐 노출한다
  (그누보드 `/api/partner`는 `mb_partner_auth=0`인 마스터딜러를 안 띄움). **PCB 검토 화면
  (`PcbReviewDetail`)은 적용 완료**, BOM 검토 모달은 `include-master-dealers`만 붙이면 됨(아직 opt-in 안 함).
- **발주 단계 마진/재선정 UI 미사용**: POI `selected_sub_order_item_id`/`margin_rate`는 컬럼만 존재.
- **물류 목록 공유 API**: `_searchWithPartnerOrders`는 발주 관리와 공유 — `masterDealerMbNo` 스코프
  추가가 다른 역할 동작을 깨지 않도록 주의.
- **readonly 모드의 API 호출 차이**: `RfqDetailMaster`는 readonly(관리자 보기)에선 마스터딜러 본인 전용
  `/api/masterDealerPartners/myPartners` 호출을 생략한다(관리자 토큰으로 호출하면 의미 없는/잘못된 결과).
  `fetchAll` 수정 시 이 분기를 깨지 않도록 주의.

## Sources

- `doc/master-dealer.md` (개요·흐름·격리·운영주의)
- `doc/master-dealer-data.md` (DB 스키마 전수)
- `doc/master-dealer-estimate.md` (BOM 견적 계층 1~4단계)
- `doc/master-dealer-pcb-estimate.md` (PCB 견적 2단 중개·발주 연계·EQ 단일화)
- `doc/master-dealer-order.md` (발주 계층 5단계)
- `doc/master-dealer-shipment.md` (물류 두 트랙 6단계)
- `doc/flow-visual.html` (3자 레인 다이어그램)
- `src/types/auth.ts`, `src/composables/useCurrentUser.ts`, `src/router/index.ts`, `src/components/SideNav.vue`
- `src/views/MasterDealerPartners.vue`, `src/views/RfqDetailMaster.vue`, `src/views/PurchaseOrderDetailMaster.vue`
- `src/views/RfqDetail.vue`, `src/views/RfqHistory.types.ts` (관리자 readonly 위임·`masterDealer` 플래그)
- `src/components/bom/PartnerQuoteModal.vue`
- `src/views/ShipmentTracking.vue`, `src/views/ShipmentTracking.types.ts`, `src/components/shipment/ShipmentListRowItem.vue`
- `src/components/shipment/ShipmentDocBoard.vue`, `src/components/shipment/ShipmentPanel.vue`
- `src/views/PcbRfqDetailMaster.vue` (PCB 견적 2단 중개), `src/views/PcbPurchaseOrderDetail.vue`, `src/views/PcbPurchaseOrderHistory.vue`(견적건 1행 병합), `src/views/PcbShipmentTracking.vue` (PCB 두 트랙)
- (백엔드 `samplepcb_xpse`) `SpMasterDealerPartner*`, `G5MemberRepository`, `SpPartnerEstimateDocument/Item`, `SpPartnerOrderDocument/Item`, `SpEstimateService`, `SpPartnerEstimateResource`, `SpPartnerOrderResource`, `SpEstimateDocumentRepositoryImpl`, `SpPcbPartnerOrder*`(견적 parent/selected_sub/margin), `SpPcbPartnerOrderDocument*`(EQ 미러·prep)
- (마이그레이션) `create_sp_master_dealer_partner.sql`, `alter_sp_partner_estimate_masterdealer.sql`, `alter_sp_partner_order_masterdealer.sql`, `alter_sp_pcb_partner_order_masterdealer.sql`
