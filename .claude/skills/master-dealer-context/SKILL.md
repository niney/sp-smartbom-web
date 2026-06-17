---
name: master-dealer-context
description: >-
  sp-smartbom 프로젝트의 "마스터딜러(MASTER_DEALER) 2단 중개" 작업을 새 세션에서 이어가기 위한
  온보딩 컨텍스트. 관리자 ↔ 마스터딜러 ↔ 하위 협력사 3자 중개(견적/발주/물류)의 구조·핵심 개념·
  파일 맵·구현 상태·운영 함정을 한 번에 파악시킨다. 다음 중 하나라도 등장하면 반드시 이 스킬을 먼저
  참고할 것: "마스터딜러", "master dealer", "MASTER_DEALER", parent_mb_no, 2단/3자 중개,
  하위 협력사, 마진(margin_rate), 소속 매핑(sp_master_dealer_partner), RfqDetailMaster,
  PurchaseOrderDetailMaster, ShipmentListRowItem, 물류 두 트랙, selected_sub. 견적/발주/물류
  코드를 만지는데 마스터딜러 흐름이 얽혀 있을 때, 또는 "이전 마스터딜러 작업 이어서" 같은 요청에도
  적용. 추측으로 시작하지 말고 이 스킬과 doc/master-dealer*.md 를 먼저 읽을 것.
---

# 마스터딜러 2단 중개 — 작업 이어가기 컨텍스트

`63ac4e6`(프론트) 이후 도입된 **관리자 ↔ 마스터딜러 ↔ 하위 협력사** 2단 중개 구조의 작업을
새 세션에서 빠르게 파악해 **이어서** 진행하기 위한 스킬이다.

이 스킬 자체는 "지도"다. 깊은 내용은 레포 안의 `doc/master-dealer*.md`가 정본(正本)이며, 이 스킬은
중복하지 않고 그 문서들을 가리킨다. 코드를 수정하기 전에 **관련 문서와 실제 파일을 먼저 확인**할 것.

## 0. 가장 먼저 할 일

1. 아래 **1분 멘탈 모델**을 읽고 구조를 머리에 넣는다.
2. 작업 영역에 해당하는 `doc/master-dealer-*.md`를 읽는다(§3 인덱스).
3. 수정 대상 **실제 파일을 Read**해 현재 상태를 확인한다(문서는 작성 시점 기준 — 코드가 정답).
4. 백엔드가 얽히면 **두 레포**임을 기억한다(§2). 백엔드는 별도 경로.

문서가 코드와 어긋나면 **코드를 신뢰**하고, 끝나고 해당 문서를 갱신한다.

## 1. 1분 멘탈 모델

- 마스터딜러는 **양면적**이다: 관리자에겐 *협력사처럼* 받고, 하위 협력사에겐 *관리자처럼* 보낸다.
- 관리자에게 회신하는 가격 = **하위 협력사 선정가 + 마스터딜러 마진(%)**. 마진 적용가는 `selected_price`
  JSON에 **박제(저장)**된다(`applyMargin`: `unitPrice × (1+margin/100)`).
- 견적서(`sp_estimate_document`) 1건에 협력사 견적서(PED)가 여러 개 달리는 기존 구조는 유지.
  **"누가 이 요청을 보냈는가"** 를 PED/POD의 `parent_mb_no`로 표현한다:
  - `parent_mb_no = 0` → **관리자 직접** 요청(기존 동작과 동일, 센티넬).
  - `parent_mb_no = 마스터딜러 mb_no` → 그 마스터딜러가 하위에 보낸 요청.
  - **NULL이 아니라 0을 쓰는 이유**: MySQL UNIQUE가 NULL 중복을 허용하므로, 0 센티넬로
    협력사당 직접요청 1건을 보장. UK는 `(estimate_document_id, mb_no)` →
    `(estimate_document_id, mb_no, parent_mb_no)`로 확장됨.
- **역할 식별**:
  - 관리자: JWT `mb_level === 10` → `ADMIN`
  - 마스터딜러: JWT `member_type === 'MASTER_DEALER'` → `MASTER_DEALER`
    (백엔드 단건 판정은 `g5_member.mb_1 === 'MASTER_DEALER'`, `G5MemberRepository.findByMb1`)
  - 협력사: 그 외 → `PARTNER`
  - 백엔드에서 요청 주체별 parent 결정: `mbLevel == 10 ? 0 : (int) principal.getMbNo()`.
- **격리(가시성)**: 관리자는 `parent_mb_no=0`만, 협력사는 `mb_no=나`, 마스터딜러는
  견적/RFQ는 `mb_no=나`(자기 PED), **물류/발주 목록은 `mb_no=나 OR parent_mb_no=나`(두 트랙)**.

## 2. 두 개의 레포

| 레포 | 경로 | 역할 |
|------|------|------|
| 프론트 | `D:\work\workspace_other\sp-smartbom-web` (현재) | Vue 3 + TS + Tailwind v4. 화면/라우팅/역할 |
| 백엔드 | `D:\work\workspace_other\samplepcb_xpse` | Spring Boot + JPA/QueryDSL + MySQL. API/엔티티/격리쿼리 |

- API 문서(Swagger): `localhost:8081/v3/api-docs/sp-api`.
- MySQL은 구버전(charset `utf8`, `utf8mb4` 아님). 마이그레이션은 **수동 SQL**(Flyway 미사용),
  위치 `samplepcb_xpse/src/main/resources/db/migration/`.

## 3. 문서 인덱스 (정본)

작업 영역에 맞는 문서를 읽는다. 모두 `doc/` 아래.

| 작업 영역 | 문서 |
|-----------|------|
| 전체 개요·흐름·격리·운영주의 | `doc/master-dealer.md` |
| DB 스키마(테이블/컬럼/UK/마이그레이션 SQL) | `doc/master-dealer-data.md` |
| 견적 계층(BOM: 역할분리·소속·parent·비교/선정/마진·RFQ 상세) | `doc/master-dealer-estimate.md` |
| PCB 견적(RFQ) 계층(flat 모델·parent·하위 비교/선정/마진·PcbRfqDetailMaster) | `doc/master-dealer-pcb-estimate.md` |
| 발주 계층(POD parent·발주 준비 API·발주 상세) | `doc/master-dealer-order.md` |
| 물류 두 트랙(격리·역할 자동 전환·주문건 그룹 UI) | `doc/master-dealer-shipment.md` |
| 시각 흐름(3자 레인 다이어그램) | `doc/flow-visual.html` |

## 4. 핵심 파일 맵

### 프론트 (`sp-smartbom-web`)

| 영역 | 파일 |
|------|------|
| 역할 정의·도출 | `src/types/auth.ts` (`UserRole`, `deriveRole`, `ROLE_DEFAULT_ROUTE`) |
| 로그인 사용자(mbNo 포함) | `src/composables/useCurrentUser.ts` |
| 라우팅(역할별 동적 컴포넌트 분기) | `src/router/index.ts` |
| 메뉴 가시성 | `src/components/SideNav.vue` |
| 관리자 소속 관리 화면 | `src/views/MasterDealerPartners.vue` |
| 마스터딜러 RFQ 상세(비교/선정/마진) | `src/views/RfqDetailMaster.vue` |
| 마스터딜러 발주 상세 | `src/views/PurchaseOrderDetailMaster.vue` |
| 견적요청 후보 제한 모달 | `src/components/bom/PartnerQuoteModal.vue` (`allowedMbNos` prop) |
| 물류 화면(주문건 그룹·입고→출고) | `src/views/ShipmentTracking.vue` + `.types.ts` |
| 물류 목록 행 컴포넌트 | `src/components/shipment/ShipmentListRowItem.vue` |
| 물류 역할 강제 전환 | `src/components/shipment/ShipmentDocBoard.vue`, `ShipmentPanel.vue` (`forcedRole`) |

### 백엔드 (`samplepcb_xpse`)

| 영역 | 파일 |
|------|------|
| 소속 엔티티/리포/서비스/리소스 | `SpMasterDealerPartner*`, `G5MemberRepository.findByMb1` |
| 견적 엔티티(parent/selected_sub/margin) | `SpPartnerEstimateDocument.java`, `SpPartnerEstimateItem.java` |
| 발주 엔티티 | `SpPartnerOrderDocument.java`, `SpPartnerOrderItem.java` |
| 견적 서비스(선정·마진·격리·발주준비) | `SpEstimateService.java` (`saveMasterDealerSelection`, `applyMargin`, `getMasterDealerOrderPrep`) |
| 마스터딜러 견적 API | `SpPartnerEstimateResource.java` (`/masterDealer/{id}/subs`, `/select`) |
| 발주 API/식별 | `SpPartnerOrderResource.java` (`isMasterDealer`, `/masterDealer/orderPrep/{itId}`) |
| 격리 쿼리 | `SpEstimateDocumentRepositoryImpl.java` (`findEstimateListWithPartners`, `...WithPartnerOrders`) |
| parent 조회 메서드 | `SpPartnerEstimateDocumentRepository`, `SpPartnerOrderDocumentRepository` (`...AndParentMbNo`) |

> 클래스명만으로 못 찾으면 Grep/Glob으로 확인. 코드가 문서보다 우선한다.

## 5. 구현 상태

### 완료 (1~6단계 + 후속)
- 역할 분리, 소속 매핑(CRUD+화면), 견적 `parent_mb_no` 계층·격리, 하위 비교/선정/마진,
  마스터딜러 RFQ 상세, 발주 계층·발주 준비 API·발주 상세, 물류 두 트랙·역할 자동 전환.
- 후속: 선정/마진 **복원**(재로드), 상태 변경, 비교표·다크모드·정렬, PED 납기·금액 갱신,
  **물류 화면 주문건(itId) 그룹화 — ① 하위에서 받기(입고) → ② 관리자에 보내기(출고), 소프트 게이팅**.

### PCB 견적(RFQ) 2단 중개 — 구현 완료
- `sp_pcb_partner_order`에 `parent_mb_no`/`selected_sub_partner_order_id`/`margin_rate` 추가(UK 확장),
  `/request` 마스터딜러 확장(parent 스코프 diff·소속 검증), `/masterDealer/{id}/subs`·`/select`,
  격리(관리자=parent0, 선정/취소도 트랙 한정), 프론트 `PcbRfqDetailMaster.vue` + 라우터 분기.
  마이그레이션 `alter_sp_pcb_partner_order_masterdealer.sql`(수동 적용). 정본: `doc/master-dealer-pcb-estimate.md`.
- **관리자 → 마스터딜러 견적요청 진입**: `PartnerQuoteModal`에 `includeMasterDealers` prop
  (`/api/masterDealerPartners/masterDealers` 병합). **PCB(`PcbReviewDetail`)·BOM(`BomReview`) 모두 적용 완료**.
- **PCB 발주 연계(견적 선정 → 하위 발주)**: `SpPcbPartnerOrderDocumentService.getDetail`이 MD 수주건에
  prep(선정 하위 mb_no/회사명/하위가)를 동봉 → `PcbPurchaseOrderDetail`이 "재발주(자유선택)"를
  "하위 협력사 발주(선정 고정 + 하위가 프리필)"로 교체. 발주는 발주(수주) 상세에서, 발주가=하위가(마진 X).
  정본: `doc/master-dealer-pcb-estimate.md` §6.
- **PCB EQ 단일화**: 한 견적건의 EQ/생산은 하위 발주서(B) 하나에서만. 생산=하위(+MD fallback), **승인=관리자만**,
  관리자↔MD 발주서(A)는 자체 EQ 없이 B를 **미러**(+"마스터딜러 경유" 배지). 관리자는 A 상세에서 B의 EQ 패널로 승인.
  백엔드 `isOrderer`=관리자만/`isReceiver`=mb+parent fallback/경유 EQ 차단/`mirrorToParent`/`getDetail` eqDocId·myEqRole 위임,
  프론트 `PcbPurchaseOrderDetail`(eqDocId 위임)·`PcbPurchaseOrderHistory`(eqRoleOf, MD=null). 정본: `…pcb-estimate.md` §7. DB 변경 없음.
- **PCB 발주 내역 MD 병합 목록**: 견적건당 수주+발주를 1행으로 — 백엔드 `_searchGrouped`(MD 전용, `SpPcbPartnerOrderDocGroupDTO` inbound/outbound),
  프론트 `PcbPurchaseOrderHistory`가 MD면 그룹 호출 → 중개체인·수주가→발주가(마진)·단일상태 1행, 클릭=수주 허브 상세. 정본 §6.

### 미구현 / 후속 과제 (중요)
- 발주 단계 POI `selected_sub_order_item_id`/`margin_rate`(BOM)는 **컬럼만** 존재(현재 발주 화면은
  견적 `selected_sub` 연동으로 동작 — 발주 단계 자체의 하위 재선정/마진 UI는 미사용).

## 6. 운영 함정 (작업 전 확인)

- **마이그레이션 SQL 적용 필수**(엔티티가 새 컬럼 참조 — 미적용 시 부팅/쿼리 실패):
  `create_sp_master_dealer_partner.sql`, `alter_sp_partner_estimate_masterdealer.sql`,
  `alter_sp_partner_order_masterdealer.sql`. SQL은 사용자가 **수동 적용**한다(직접 DB 실행 금지,
  파일만 만들어 두고 안내).
- 마스터딜러 회원은 `g5_member.mb_1 = 'MASTER_DEALER'`로 지정돼야 식별/목록에 잡힌다.
- **백엔드 코드 변경 후 재시작 필요** — 실행 중 JVM은 옛 클래스를 들고 있어 `compileJava`만으로는
  반영 안 됨(IntelliJ/Gradle 재실행).
- 검증: 프론트 타입체크는 `npx vue-tsc -b <repo>\tsconfig.json` (작업 디렉토리가 `doc/`면 루트
  tsconfig 경로 명시). 백엔드는 `gradlew compileJava`.
- 커밋 관행: 문서(`doc/`)와 코드(`src/`)는 **분리 커밋**. 메시지 prefix `feat(master-dealer)` /
  `docs` / `fix(master-dealer)`. 커밋은 사용자가 명시 요청할 때만.

## 7. 이어가기 체크리스트

작업을 시작하기 전에 스스로 점검:

1. 작업이 **어느 계층**인가? (견적 / 발주 / 물류 / 소속 / 역할) → §3에서 해당 문서 읽기.
2. **양쪽 레포** 중 어디를 만지나? 백엔드면 §2 경로로 이동.
3. `parent_mb_no` 의미(0=관리자직접 vs 마스터딜러mb_no)와 **격리 쿼리**에 영향이 있나?
4. 가격을 다룬다면 **마진 박제**(`selected_price` JSON) 흐름을 깨지 않는가?
5. 화면이면 **역할 분기**(`deriveRole`/동적 컴포넌트/`forcedRole`)를 따르는가?
6. DB 컬럼 추가면 **마이그레이션 SQL 파일 작성 + 엔티티 매핑 + UK 영향** 확인.
7. 끝나면 **타입체크/컴파일** → 관련 `doc/master-dealer-*.md` **갱신**.
