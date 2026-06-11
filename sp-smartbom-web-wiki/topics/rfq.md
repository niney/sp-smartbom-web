# RFQ (견적요청)

## Purpose

RFQ 모듈은 협력사 견적요청의 전체 생명주기를 관리한다. BOM 항목에 대해 외부 협력사(공급업체)의 가격이 필요할 때 관리자가 RFQ를 발송하고, 협력사가 견적을 회신하면 관리자가 이를 검토, 비교, 선정한다. BOM 분석 단계와 최종 발주/조달 단계를 연결하는 모듈이다.

## Architecture

**주요 파일:**
- `src/views/RfqHistory.vue` — 관리자 화면: 협력사 견적 요약이 포함된 견적 목록 (라우트: `/rfq-history`)
- `src/views/RfqHistoryPartner.vue` — 협력사 화면: 같은 라우트, 역할에 따라 동적 import로 전환
- `src/views/RfqDetail.vue` — 협력사의 견적 상세 편집 화면 (라우트: `/rfq-history/:id`)
- `src/views/QuoteComparison.vue` — 견적별 협력사 견적 비교 화면 (라우트: `/rfq-history/:id/comparison`)
- `src/views/RfqHistory.types.ts` — RFQ 관련 공유 TypeScript 타입
- `src/components/rfq/RfqItemTable.vue` — RFQ 항목 테이블 컴포넌트 (세트 정보 있으면 필요수량 컬럼·미달 경고 포함)
- `src/components/rfq/rfqQty.ts` — 세트수량 반영 필요수량 계산 헬퍼 (`getBomQty`, `getNeededQty`)
- `src/components/rfq/QuoteItemCardList.vue` — 견적 항목 카드형 표시
- `src/components/rfq/QuoteComparisonPanel.vue` — RFQ와 BOM 검토 양쪽에서 사용되는 비교 패널

**역할 기반 라우팅:** 라우터가 동일 경로에서 ADMIN이면 `RfqHistory.vue`, PARTNER이면 `RfqHistoryPartner.vue`를 동적으로 import한다.

**관리자 → 마스터딜러 readonly 위임:** 관리자가 RFQ 내역에서 마스터딜러 협력사 PED를 클릭하면 `RfqDetail.vue`가 `detail.masterDealer === true`를 감지해 `RfqDetailMaster`를 `readonly`로 렌더 — 하위 협력사 비교표·선정·마진을 편집 없이 그대로 열람한다(2026-06).

## Talks To

- **검색 서버 API:**
  - `GET /api/spEstimates/_searchWithPartners` — 협력사 견적 정보가 포함된 견적 목록
  - `GET /api/spPartnerEstimates/estimateDocuments/{id}` — 견적별 협력사 견적 문서 조회
  - `POST /api/spPartnerEstimates/partnerEstimateDocuments/{id}` — 협력사 견적 상태/항목 수정
- **QuoteComparisonPanel**은 `BomReview.vue`에서도 사용되는 공유 컴포넌트이다.

## API Surface

**RfqHistory (관리자):**
- 검색(`q`)과 상태 필터가 있는 페이지네이션 목록
- 견적 문서별 협력사 견적을 펼치는 확장 가능한 그룹
- 협력사 상태 뱃지와 가격 요약

**RfqDetail (협력사):**
- 항목별 가격 편집 (`selectedPrice` 구조)
- 상태 전환: `협력사 견적접수` → `협력사 견적완료`
- 항목별 파일 첨부
- **세트수량 반영(2026-06):** 견적서에 세트 정보(`setQuantity`/`spareQuantity`)가 있으면 헤더에 "세트 N · 예비 M" 칩 + 테이블에 필요수량 컬럼(`getNeededQty` = BOM수량 × (세트+예비)) 표시. 미입력 항목의 qty 기본값을 max(base qty, 필요수량)으로 보정하고, 필요수량 미달 행은 rose 경고 + footer에 "필요수량 미달 N건" 배지

**QuoteComparison:**
- 기본 견적 + 모든 협력사 문서를 병렬로 조회
- 항목별 협력사 선정 (`selectedPartners` 맵: `estimateItemId → partnerEstimateItemId`)
- 최저가 협력사를 시스템 추천으로 자동 선택

## Data

**주요 타입** (`RfqHistory.types.ts`):
- `EstimateDoc` — 협력사 견적 요약(`PartnerEstimate[]`)이 포함된 견적
- `EstimateDetail` — 항목(`ItemDTO[]`)이 포함된 전체 협력사 견적 문서. `setQuantity`/`spareQuantity`(견적서 문서 레벨 세트 정보, 필요수량 계산용)와 `masterDealer?`(협력사가 마스터딜러인지 — 관리자 readonly 위임 분기 플래그) 포함
- `ItemDTO` — 견적 항목, PCB 부품 정보, 협력사 견적 필드 통합
- `SelectedPrice` — 협력사 견적 가격 (pkg, unitPrice, qty, moq, stock)
- `PartnerOrder` — 이전 RFQ 흐름용 레거시 타입 (G5 쇼핑몰 연동)

## Key Decisions

- **라우트 레벨 역할 전환:** 하나의 컴포넌트 내 조건부 렌더링 대신 역할별로 완전히 다른 Vue 파일을 로드하여 각 화면을 깔끔하게 유지.
- **PCB RFQ는 별도 모듈:** PCB 제작 견적의 협력사 견적요청(`/pcb-rfq-history`, `sp_pcb_partner_order`)은 본 모듈(BOM 부품 RFQ)과 테이블·API·화면이 전부 분리된 미러 구현이다. `PartnerQuoteModal`만 공유(`preselectedMbNos` prop — 기존 배정 미리 체크, 배정 있으면 빈 제출=전체 해제 허용). → [PCB 협력사 흐름](pcb-partner-order.md)·[BOM→PCB 미러링](../concepts/bom-pcb-mirroring.md)
- **견적 비교 자동 선정:** 사전 선정된 협력사가 없으면 항목별 최저가 협력사를 추천으로 자동 선택.
- **공유 타입 파일:** `RfqHistory.types.ts`에 RFQ 관련 타입을 중앙 관리하여 화면 간 중복 방지. `ItemDTO`에 `selectedSubPartnerEstimateItemId`/`marginRate`(마스터딜러 선정/마진 복원용) 추가.
- **마스터딜러 견적 계층:** `MASTER_DEALER`는 `rfq-history/:id` → `RfqDetailMaster`로 분기해, 같은 견적서의 하위 협력사 견적을 비교표로 보고 선정 + 마진을 저장한다(`/masterDealer/{id}/subs`·`/select`). 격리는 PED `parent_mb_no`로 처리(관리자=0만, 마스터딜러=자기 `mb_no`). 2026-06부터 관리자도 마스터딜러 PED 진입 시 `RfqDetailMaster`를 readonly로 위임받아 하위 진행을 가시화. → [마스터딜러](master-dealer.md)·[마스터딜러 중개 구조](../concepts/master-dealer-intermediation.md)
- **RFQ 상세 세트수량 반영(2026-06):** 합계 공식(`unitPrice × 입력 qty`)은 바꾸지 않는다 — 수량은 협력사 입력값이고 합계 = `PED.estimatePrice` 박제 정합이 유지되어야 하므로, 세트 반영은 **수량 기본값 보정 + 미달 경고**로만 한다. 필요수량 계산(`rfqQty.getNeededQty`)은 `analysisMeta.qty` × `getQuantityMultiplier`(priceService 공유). 이미 `partnerSelectedPrice`가 있는 항목엔 보정이 소급되지 않고 경고로만 커버. 세트 정보 없는 기존 견적서는 동작 변화 없음.
- **견적 비교 탭 세트수량 적용 → 롤백(2026-06):** 비교 탭에도 카드 필요수량 표시·회신수량 미달 배지·추천 보정(필요수량 충족 중 최저 단가 우선)을 적용했다가(e278168) 같은 날 롤백(c7888f8). 사유: 프로젝트가 **세트수량 박제 모델**(수량이 단일 진실 — 세트/예비 변경 시 BOM 검토에서 행 수량 자체를 max(BOM수량 × (세트+예비), MOQ)로 재설정)로 전환되면서 파생 set-aware 계산 계열이 제거됐고, 비교 탭은 박제된 `selected_price.qty`를 그대로 표시하는 방식으로 대체됐기 때문. 추천은 기존 **최저 단가 단일 기준**으로 복원. RFQ 상세 세트 반영(위 항목)은 유지.

## Gotchas

- `QuoteComparisonPanel` 컴포넌트가 두 컨텍스트(RFQ 비교 페이지, BOM 검토 인라인)에서 사용되어 데이터 형태나 상호작용 방식이 다를 수 있다.
- `RfqHistory.vue`는 `_searchWithPartners` 엔드포인트(임베디드 협력사 데이터)를 사용하고, `QuoteComparison.vue`는 기본 견적과 협력사 데이터를 각각 조회한다 — 관련 기능인데 데이터 로딩 패턴이 다름.
- **마스터딜러 격리:** 견적 비교탭(`getEstimateDocDetailForAllPartners`)·RFQ 내역 목록은 `parent_mb_no=0`만 보이므로, 관리자는 마스터딜러가 하위에 보낸 견적을 보지 않는다. 하위 비교는 마스터딜러 전용 API로만 조회. (단, 관리자가 마스터딜러 PED 행으로 진입하면 `RfqDetailMaster` readonly 위임으로 하위 진행을 열람할 수 있음.)
- **비교 탭은 세트수량 미반영 상태:** RFQ 상세(`RfqItemTable`)는 필요수량 보정·미달 경고가 있지만, 견적 비교 탭(`QuoteComparisonPanel`/`QuoteItemCardList`)은 적용 후 롤백되어(c7888f8) 필요수량 표시·미달 배지·추천 보정이 **없다**. 추천은 최저 단가 단일 기준이며, 카드의 "필요수량"은 박제된 `selected_price.qty`(없으면 `item.qty`) 표시일 뿐 세트 곱셈 계산이 아님.
- **`sp_estimate_item.qty` 의미가 저장 주체마다 다름:** vueline(고객) 저장 문서는 qty = BOM 1세트당 수량, 관리자 BomReview 저장은 qty = 주문수량. 비교 탭이 `baseParsed?.qty ?? baseItem.qty`로 박제값을 우선하는 이유. 주문수량이 필요하면 `selected_price.qty`를 파싱해 우선 사용할 것.

## Sources

- `src/views/RfqHistory.vue`
- `src/views/RfqHistoryPartner.vue`
- `src/views/RfqDetail.vue`
- `src/views/RfqDetailMaster.vue`
- `src/views/QuoteComparison.vue`
- `src/views/RfqHistory.types.ts`
- `src/components/rfq/RfqItemTable.vue`
- `src/components/rfq/rfqQty.ts`
- `src/components/rfq/QuoteItemCardList.vue`
- `src/components/rfq/QuoteComparisonPanel.vue`
- `src/components/bom/PartnerQuoteModal.vue` (마스터딜러 후보 제한 `allowedMbNos`)
