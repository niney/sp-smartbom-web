# 마스터딜러(MASTER_DEALER) 2단 중개 구조 — 개요

`63ac4e6`(프론트) 이후 추가된 **마스터딜러 3자 중개** 구조의 입문/개요 문서입니다.
세부는 영역별 문서를 참조합니다.

| 영역 | 문서 |
|------|------|
| DB 스키마 변경 전수 | [master-dealer-data.md](./master-dealer-data.md) |
| 견적 계층 (3·4단계, BOM) | [master-dealer-estimate.md](./master-dealer-estimate.md) |
| PCB 견적(RFQ) 계층 | [master-dealer-pcb-estimate.md](./master-dealer-pcb-estimate.md) |
| 발주 계층 (5단계) | [master-dealer-order.md](./master-dealer-order.md) |
| 물류 두 트랙 (6단계) | [master-dealer-shipment.md](./master-dealer-shipment.md) |

---

## 1. 무엇을 만들었나

기존 견적/발주/물류는 **관리자 ↔ 협력사(들)** 의 1단 중개였다.
그 사이에 **마스터딜러** 계층을 넣어 **관리자 ↔ 마스터딜러 ↔ 하위 협력사(들)** 의 2단 중개로 확장했다.

- 마스터딜러는 **양면적**이다.
  - 관리자에게는 **협력사처럼** 견적/발주를 받는다.
  - 하위 협력사에게는 **관리자처럼** 견적/발주를 보낸다.
- 마스터딜러가 관리자에게 회신하는 가격 = **하위 협력사 선정가 + 마스터딜러 마진**.
- 협력사는 한 마스터딜러에 소속되며, 관리자가 협력사에 **직접 요청하는 기존 흐름도 병존**한다.

## 2. 핵심 개념 — `parent_mb_no` (상위 주체)

견적서(`sp_estimate_document`) 하나에 협력사 견적서(PED)가 여러 개 달리는 구조는 그대로 두고,
**PED/POD에 "누가 이 요청을 보냈는가"** 를 `parent_mb_no`로 표현한다.

```
sp_estimate_document (견적서)
├─ PED(mb_no=마스터딜러D, parent_mb_no=0)        ← 관리자가 D에게 요청
│    └─ PED(mb_no=협력사A, parent_mb_no=D)        ← D가 A에게 재요청
│    └─ PED(mb_no=협력사B, parent_mb_no=D)        ← D가 B에게 재요청
└─ PED(mb_no=협력사C, parent_mb_no=0)            ← 관리자가 C에게 직접요청(병존)
```

- `parent_mb_no = 0` → 관리자가 직접 보낸 최상위 요청 (기존 동작과 동일)
- `parent_mb_no = 마스터딜러 mb_no` → 그 마스터딜러가 하위 협력사에 보낸 요청
- **센티넬 0 사용 이유**: MySQL UNIQUE는 NULL 중복을 허용하므로, NULL 대신 `0`을 "관리자 직접"으로 사용해 협력사당 직접요청 1건을 보장한다.
- UK 확장: `(estimate_document_id, mb_no)` → `(estimate_document_id, mb_no, parent_mb_no)`. 같은 협력사가 직접요청 PED와 마스터딜러경유 PED를 동시에 가질 수 있게 한다.

## 3. 역할 식별

| 주체 | 식별 방법 |
|------|-----------|
| 관리자 | `mb_level === 10` (JWT) → 역할 `ADMIN` |
| 마스터딜러 | `member_type === 'MASTER_DEALER'`(JWT) → 역할 `MASTER_DEALER`. 백엔드 단건 식별은 `g5_member.mb_1 === 'MASTER_DEALER'` |
| 협력사 | 그 외 (`mb_partner_auth`) → 역할 `PARTNER` |

- 프론트 역할 도출: `src/types/auth.ts` `deriveRole()`.
- 백엔드 요청 주체별 parent 결정: `mbLevel == 10 ? 0 : (int) principal.getMbNo()` (관리자=0, 그 외=본인 mb_no).
- 백엔드 마스터딜러 단건 판정(물류 두 트랙용): `G5MemberRepository.findByMb1("MASTER_DEALER")`.

## 4. 단계별 요약

| 단계 | 내용 | 주요 커밋 |
|------|------|-----------|
| 1 | 역할 분리 — `MASTER_DEALER`를 ADMIN 매핑에서 분리, 라우트/메뉴 가시성 | F:`246ebbb` |
| 2 | 소속 매핑 — `sp_master_dealer_partner` 테이블·CRUD API·관리자 소속 관리 화면 | B:`0a4d4ef` F:`246ebbb` |
| 3 | 견적 계층 — PED `parent_mb_no`, PEI `selected_sub`/`margin_rate`, 요청 주체 기록, 격리 | B:`c1339e8`,`346dd24` |
| 4 | 마스터딜러 RFQ 화면 — 하위 비교 조회·선정·마진 저장 API + 상세 화면 | B:`bb594e2` F:`868ed1f` |
| 5 | 발주 계층 — POD `parent_mb_no`, 발주 준비 API, 마스터딜러 발주 상세 화면 | B:`2bb1d55`,`f308260` F:`b787653` |
| 6 | 물류 두 트랙 — 마스터딜러 격리(mb_no=나 OR parent=나), 발주서별 역할 자동 전환 | B:`c2e6123` F:`8d5e267` |
| 후속 | 선정/마진 복원, 상태 변경, 비교표·다크모드·정렬, PED 납기·금액 갱신 | B:`c2fbee7`,`12fd4e8` F:`84abc4e`,`d8d362c`,`dd9dea6`,`74d929d`,`8f5bd90` |

(F=프론트 `sp-smartbom-web`, B=백엔드 `samplepcb_xpse`)

## 5. End-to-End 흐름 (견적 → 발주 → 물류)

```
[견적]
관리자 → 마스터딜러에게 견적요청 (PED parent_mb_no=0)
  └ 마스터딜러 RFQ 상세에서 [하위 협력사 견적요청] (PED parent_mb_no=마스터딜러)
      └ 하위 협력사가 RfqDetail에서 평소처럼 견적 입력·회신
  └ 마스터딜러: 하위 협력사 비교 → 선정 + 마진(%) 저장
      → 마스터딜러 PEI.selected_price = 하위 선정가 ×(1+마진) 박제
      → 마스터딜러 PED.deliveryDate/estimatePrice 갱신(리스트 표시용)
  └ 관리자 견적비교탭에 마스터딜러 견적가(마진 포함)로 노출 → 선정

[발주]
관리자 → 마스터딜러에게 발주 (POD parent_mb_no=0)
  └ 마스터딜러 발주 상세: 견적 selected_sub 기반 하위 협력사 발주가(수정 가능)
      → 하위 협력사에 발주 (POD parent_mb_no=마스터딜러)

[물류]
마스터딜러는 두 트랙을 각각 진행 (발주서별 역할 자동 전환)
  - 자기 POD(관리자와의 건) → 협력사 역할(선적요청·국내도착)
  - 하위 POD(협력사와의 건) → 관리자 역할(선적·통관·완료)
```

## 6. 격리(데이터 가시성) 규칙

| 화면/쿼리 | 관리자(partnerMbNo=null) | 협력사 | 마스터딜러 |
|-----------|--------------------------|--------|------------|
| 견적 비교탭 (`getEstimateDocDetailForAllPartners`) | `parent_mb_no=0`만 | (자기 PED) | — |
| RFQ 내역 목록 (`findEstimateListWithPartners`) | `parent_mb_no=0`만 | `mb_no=나` | `mb_no=나`(자기 PED) |
| 발주/물류 목록 (`findEstimateListWithPartnerOrders`) | `parent_mb_no=0`만 | `mb_no=나` | `mb_no=나 OR parent_mb_no=나`(두 트랙) |

- 관리자는 마스터딜러가 하위에 보낸 PED/POD(`parent_mb_no=마스터딜러`)를 보지 않는다 → 마스터딜러 화면에서만 비교.
- 마스터딜러 RFQ 상세의 하위 비교는 별도 API(`/masterDealer/{pedId}/subs`)로 `parent_mb_no=나`인 PED만 조회.

## 7. 적용/운영 주의

- 동작 전 **마이그레이션 SQL 적용 필수**(엔티티가 새 컬럼 참조):
  - `create_sp_master_dealer_partner.sql`
  - `alter_sp_partner_estimate_masterdealer.sql`
  - `alter_sp_partner_order_masterdealer.sql`
- 마스터딜러 회원: `g5_member.mb_1 = 'MASTER_DEALER'` 로 지정되어야 목록/식별에 잡힌다.
- 코드 변경 후 **백엔드 재시작 필요**(실행 중 JVM은 옛 클래스를 들고 있어 `compileJava`만으로는 반영 안 됨).
- 관리자가 마스터딜러에게 견적요청하려면 마스터딜러가 견적요청 후보(`PartnerQuoteModal`)에 노출되어야 한다. `PartnerQuoteModal`에 `includeMasterDealers` prop이 추가되어 후보에 `/api/masterDealerPartners/masterDealers`를 합쳐 노출한다 — **PCB 관리자 화면(`PcbReviewDetail`)은 적용 완료**, BOM 검토 화면은 prop opt-in만 하면 됨([master-dealer-estimate.md](./master-dealer-estimate.md) §미구현). PCB 견적(RFQ) 2단 중개 전반은 [master-dealer-pcb-estimate.md](./master-dealer-pcb-estimate.md) 참조.
