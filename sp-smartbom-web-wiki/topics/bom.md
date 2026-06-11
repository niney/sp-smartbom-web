# BOM (Bill of Materials)

## Purpose

BOM 모듈은 SmartBOM의 핵심 도메인이다. 고객이 업로드한 전자부품 BOM을 검토, 분석, 가격 산정하는 기능을 담당한다. 관리자는 BOM 항목을 검토하고, 검색 엔진 백엔드에서 부품을 매칭하며, 가격 단계를 선택하고, 마진을 관리하여 견적을 준비한다. 이 모듈의 결과물은 견적관리, RFQ, 발주 모듈에서 사용된다.

## Architecture

**주요 파일:**
- `src/views/BomReview.vue` — BOM 검토 상세 페이지 (개별 견적 상세, 라우트: `/bom-review/:itId`)
- `src/views/BomReviewList.vue` — 전체 견적 목록 페이지 (라우트: `/bom-review`)
- `src/views/BomOrder.vue` — 확정된 주문의 BOM 발주 화면 (라우트: `/bom-order/:odId/:itId`)
- `src/components/bom/BomOriginTable.vue` — 원본 BOM 데이터 표시 (좌측 패널)
- `src/components/bom/BomResultTable.vue` — 매칭/가격 산정 결과 표시 (우측 패널)
- `src/components/bom/BomDetailTable.vue` — 상세 보기 모드
- `src/components/bom/BomExpandedTable.vue` — 확장 보기 모드
- `src/components/bom/BomItemDetail.vue` — 개별 BOM 항목 상세 표시
- `src/components/bom/BomOrderPanel.vue` — 주문 요약 패널 (배송비, 수수료, 합계)
- `src/components/bom/PartSearchModal.vue` — 부품 검색/추가/교체 모달
- `src/components/bom/PartnerQuoteModal.vue` — 협력사 견적 관리 모달
- `src/components/bom/PartRfqModal.vue` — 협력사 견적요청 발송 모달

**진입점:** `BomReview.vue`가 주요 작업 화면이다. 좌측에 원본 BOM, 우측에 결과를 배치하는 분할 패널 레이아웃(`useResizePanel`)을 사용하며, `useScrollSync`로 스크롤을 동기화한다.

**보기 모드:** `basic`, `expanded`, `detail` 세 가지 모드를 쿠키로 저장하여 전환 가능.

**영역 명명:** 화면 영역을 가리킬 때 `doc/bom-review-wireframe.html`의 영역 코드를 사용한다 — 공통 레이아웃 `@sidenav`/`@topbar`/`@main`, 페이지 내부 `@header`(견적명·상태·액션), `@toolbar`, `@summary`(BomOrderPanel), `@tabs`, `@origin`(원본 패널), `@result`(결과 테이블), `@comparison`(견적 비교), `@modal.*`(part-search / part-manual / partner-quote / part-rfq / delete-confirm / partner-release).

## Talks To

- **검색 서버 API** (`VITE_SEARCH_SERVER_URL`):
  - `GET /api/spEstimates/_search` — 견적 목록 (페이지네이션)
  - `GET /api/spEstimates/{id}` — 견적 상세 + 항목 조회
  - `POST /api/spEstimates/{id}` — 견적 항목 저장/수정
  - `POST /api/spPartnerEstimates/...` — 협력사 견적 관련 작업
- **SamplePCB URL** (`VITE_SAMPLEPCB_URL`):
  - 레거시 견적서 팝업 열기: `/shop/estimate_form.php?it_id={itId}`
- **priceService** — 모든 가격 계산 (마진, MOQ, 세트수량 반영 가격)
- **authService / fetchService** — JWT 인증 API 호출

## API Surface

BomReview에서 제공하는 주요 기능:
- **부품 선택:** 개별 항목 체크/해제 (`analysisMeta.checked`)
- **RFQ 선택:** 협력사 견적요청용 별도 체크 (`analysisMeta.rfqChecked`)
- **소프트 삭제/복원:** `analysisMeta.deleted` 플래그 (되돌리기 가능)
- **부품 교체/추가:** `PartSearchModal`을 `add` 또는 `swap` 모드로 열기
- **상태 관리:** 견적 상태 변경 드롭다운 (`견적접수`, `협력사 견적접수`, `협력사 견적완료`)
- **주문 요약:** 배송비, 관리비, 납기, 마진율 편집
- **세트수량/예비수량:** 입력 확정(`@change`) 시 `applySetQuantities`가 각 행 수량을 필요수량(= BOM수량 × (세트+예비), MOQ 하한)으로 일괄 재설정 + 가격구간 재계산
- **수량 일괄 반영 배너:** 세트 정보 대비 필요수량 미반영 항목이 있으면(주로 구버전 저장 문서) 안내 배너 + "수량 일괄 반영" 버튼 노출 (`setUnderNeededCount`)

## Data

**핵심 타입:** `SpEstimateItemDTO` (`src/types/bom.ts` 정의)
- `pcbPartDocId`, `qty`, `analysisMeta` (분석 결과 + UI 상태), `selectedPrice`, `savedPrice`, `confirmedPrice`, `itemMarginRate` 포함

**AnalysisMeta 내부:**
- 부품 매칭 결과 (`parts: Part`), 디버그 정보, 행 인덱스
- UI 상태: `checked`, `rfqChecked`, `deleted`, `priceOverride`, `qty`

**가격 모델:** `Price`(유통사 + 패키징)별 `PriceStep[]` 다단계 가격. MOQ, 브레이크 수량, 패키지 유형(Cut Tape 우선)을 고려한 가격 선택.

**수량 모델:** 행 수량(`selectedPrice.qty`)이 단일 진실. 세트수량/예비수량은 계산 시점에 곱하는 파생값이 아니라, 입력 시 수량 자체에 박제된다. 소계/합계/마진(`calculateMarginSummary`)은 단순 `판매가 × 수량`.

**저장:** 쿠키로 UI 설정 저장 (`bom_show_origin`, `bom_view_mode`). 데이터는 REST API를 통해 조회/저장.

## Key Decisions

- **스크롤 동기화 분할 패널:** 원본 BOM과 결과 테이블이 행 높이를 맞추며 동시 스크롤되어, 원본 대비 분석 결과를 나란히 비교할 수 있다.
- **소프트 삭제 패턴:** 항목을 실제로 삭제하지 않고 `deleted` 플래그로 표시하여 일괄 복원이 가능하다.
- **이중 선택 모델:** 견적용 `checked`와 협력사 RFQ용 `rfqChecked` 플래그를 각 항목에 별도 관리.
- **가격 오버라이드 계층:** `priceOverride` > 개별 `itemMarginRate` > 전체 `globalMarginRate` > 원가.
- **세트수량 박제 전환 (2026-06):** 수량이 단일 진실이 되도록 모델을 전환했다. 이전에는 세트/예비수량을 계산 시점에 곱하는 파생 계산(`getSetAware*`/`getEffectiveQty` 계열, priceService)을 사용했으나, 이를 제거하고 세트/예비수량 입력 확정 시 `applySetQuantities`(BomReview)가 행 수량(`selectedPrice.qty`)을 필요수량 = `BOM수량 × (세트+예비)`(MOQ 하한)로 일괄 재설정 + 가격구간 재계산하는 방식으로 변경. 이후 소계·합계·마진은 단순 `판매가 × 수량`이다. 협력사 확정 항목은 회신 수량 기준 견적이므로 수량을 건드리지 않고, 미달 시 QTY 아래 "조립 가능 N/M세트"(+ 협력사면 "협력사 재요청 검토") 표시로 재요청을 유도한다. 행 수량의 수동 축소(재고 부족 등)는 허용. 저장된 문서 로드 시에는 수량을 건드리지 않으며, 구버전 문서는 안내 배너의 "수량 일괄 반영" 버튼으로 전환한다. priceService에는 필요수량 계산 공유용 `getQuantityMultiplier`만 남았다.
- **쿠키 기반 보기 설정:** 보기 모드와 패널 표시 여부가 서버 호출 없이 페이지 새로고침에도 유지된다.
- **영역 명명 합의 (2026-06):** 화면 위치 소통용 영역 코드(`@toolbar`, `@summary` 등)를 `doc/bom-review-wireframe.html` 와이어프레임으로 문서화했다.

## Gotchas

- `BomReview.vue`와 `BomOrder.vue`는 코드가 상당 부분 중복된다 (같은 import, 유사한 상태 관리). 한쪽 수정 시 다른 쪽도 확인 필요.
- `savedPrice`는 프론트엔드 비교용 필드로 서버에 전송되지 않는다.
- `analysisMeta` 객체에 백엔드 분석 결과와 프론트엔드 UI 상태(`checked`, `deleted`, `rfqChecked`)가 혼재되어 있어, 저장 시 전체 객체가 서버로 전송된다.
- `sp_estimate_item.qty`의 의미가 저장 주체마다 다르다(세트수량 박제 모델의 함정) — 관리자 화면은 박제된 필요수량을 저장하지만, 다른 경로(vueline 등)로 저장된 문서는 그렇지 않을 수 있다. 저장된 문서 로드 시 수량을 자동 조정하지 않으므로 구버전 문서는 배너로 일괄 반영해야 한다.
- 세트수량 파생 계산 계열(`getSetAware*`/`getEffectiveQty`)은 2026-06에 제거되었다. 과거 코드/문서를 참고할 때 해당 함수 기준 설명은 더 이상 유효하지 않다.
- `BomExpandedTable`(확장 뷰)에는 `BomDetailTable`과 달리 협력사 잠금 검사가 없어, 확장 뷰에서 수량/패키지 변경 시 선정 보호가 적용되지 않는다.

## Sources

- `src/views/BomReview.vue`
- `src/views/BomReviewList.vue`
- `src/views/BomOrder.vue`
- `src/components/bom/BomOriginTable.vue`
- `src/components/bom/BomResultTable.vue`
- `src/components/bom/BomDetailTable.vue`
- `src/components/bom/BomExpandedTable.vue`
- `src/components/bom/BomItemDetail.vue`
- `src/components/bom/BomOrderPanel.vue`
- `src/components/bom/PartSearchModal.vue`
- `src/components/bom/PartnerQuoteModal.vue`
- `src/components/bom/PartRfqModal.vue`
- `src/types/bom.ts`
- `src/services/priceService.ts`
- `doc/bom-review.md`
- `doc/bom-review-detail-frontend.md`
- `doc/bom-review-wireframe.html`
