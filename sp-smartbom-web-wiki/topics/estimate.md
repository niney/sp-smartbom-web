# 견적서

## Purpose

견적서 모듈은 고객에게 전달할 공식 견적 문서의 생성과 이메일 발송을 담당한다. 인쇄용 견적서 화면과 이메일 발송 기능을 제공한다. BOM 검토에서 가격이 확정된 후 견적서를 생성하여 고객에게 전달하는 하위 단계이다.

## Architecture

**주요 파일:**
- `src/components/estimate/EstimatePrintModal.vue` — 인쇄용 견적서를 렌더링하는 모달 ("견적서(v2)"로 열림)
- `src/components/estimate/EstimateMailModal.vue` — 고객에게 견적서 이메일을 작성·발송하는 모달

두 모달 모두 `QuoteManagement.vue`와 `BomReviewList.vue`에서 동일하게 사용된다.

## Talks To

- **QuoteManagement / BomReviewList** — 이 모달을 여는 상위 화면
- **검색 서버 API** — 렌더링용 견적 상세 데이터 조회
- **이메일 API** — `EstimateMailModal`을 통한 견적서 이메일 발송

## API Surface

**EstimatePrintModal props:**
- `isOpen: boolean` — 모달 표시 여부
- `itId: string` — 렌더링할 견적 항목 ID
- 이벤트: `close`

**EstimateMailModal props:**
- `isOpen: boolean` — 모달 표시 여부
- `itId: string` — 첨부할 견적
- `email: string` — 수신자 이메일 (사전 입력)
- `name: string` — 수신자 이름 (사전 입력)
- 이벤트: `close`

## Data

견적서 렌더링에 `src/types/bom.ts`의 `SpEstimateDetailDTO` 및 관련 타입을 사용한다. 인쇄 모달은 이 데이터를 고객용 문서 레이아웃으로 포맷한다.

## Key Decisions

- **모달 기반 아키텍처:** 견적서를 별도 페이지가 아닌 모달로 열어 사용자가 견적 목록 컨텍스트를 유지하도록 한다.
- **이중 견적서 버전:** 레거시 견적서 양식(PHP 백엔드의 `window.open`)과 새로운 Vue 기반 "v2" 인쇄 모달을 모두 지원한다.

## Gotchas

- 레거시 견적서 양식(`estimate_form.php`)은 SamplePCB URL로 `window.open`되는 완전히 별개의 시스템이다.
- `QuoteManagement.vue`와 `BomReviewList.vue` 모두 동일한 패턴으로 이 모달들을 통합한다.

## Sources

- `src/components/estimate/EstimatePrintModal.vue`
- `src/components/estimate/EstimateMailModal.vue`
