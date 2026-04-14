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
- `src/components/rfq/RfqItemTable.vue` — RFQ 항목 테이블 컴포넌트
- `src/components/rfq/QuoteItemCardList.vue` — 견적 항목 카드형 표시
- `src/components/rfq/QuoteComparisonPanel.vue` — RFQ와 BOM 검토 양쪽에서 사용되는 비교 패널

**역할 기반 라우팅:** 라우터가 동일 경로에서 ADMIN이면 `RfqHistory.vue`, PARTNER이면 `RfqHistoryPartner.vue`를 동적으로 import한다.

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

**QuoteComparison:**
- 기본 견적 + 모든 협력사 문서를 병렬로 조회
- 항목별 협력사 선정 (`selectedPartners` 맵: `estimateItemId → partnerEstimateItemId`)
- 최저가 협력사를 시스템 추천으로 자동 선택

## Data

**주요 타입** (`RfqHistory.types.ts`):
- `EstimateDoc` — 협력사 견적 요약(`PartnerEstimate[]`)이 포함된 견적
- `EstimateDetail` — 항목(`ItemDTO[]`)이 포함된 전체 협력사 견적 문서
- `ItemDTO` — 견적 항목, PCB 부품 정보, 협력사 견적 필드 통합
- `SelectedPrice` — 협력사 견적 가격 (pkg, unitPrice, qty, moq, stock)
- `PartnerOrder` — 이전 RFQ 흐름용 레거시 타입 (G5 쇼핑몰 연동)

## Key Decisions

- **라우트 레벨 역할 전환:** 하나의 컴포넌트 내 조건부 렌더링 대신 역할별로 완전히 다른 Vue 파일을 로드하여 각 화면을 깔끔하게 유지.
- **견적 비교 자동 선정:** 사전 선정된 협력사가 없으면 항목별 최저가 협력사를 추천으로 자동 선택.
- **공유 타입 파일:** `RfqHistory.types.ts`에 RFQ 관련 타입을 중앙 관리하여 화면 간 중복 방지.

## Gotchas

- `QuoteComparisonPanel` 컴포넌트가 두 컨텍스트(RFQ 비교 페이지, BOM 검토 인라인)에서 사용되어 데이터 형태나 상호작용 방식이 다를 수 있다.
- `RfqHistory.vue`는 `_searchWithPartners` 엔드포인트(임베디드 협력사 데이터)를 사용하고, `QuoteComparison.vue`는 기본 견적과 협력사 데이터를 각각 조회한다 — 관련 기능인데 데이터 로딩 패턴이 다름.

## Sources

- `src/views/RfqHistory.vue`
- `src/views/RfqHistoryPartner.vue`
- `src/views/RfqDetail.vue`
- `src/views/QuoteComparison.vue`
- `src/views/RfqHistory.types.ts`
- `src/components/rfq/RfqItemTable.vue`
- `src/components/rfq/QuoteItemCardList.vue`
- `src/components/rfq/QuoteComparisonPanel.vue`
