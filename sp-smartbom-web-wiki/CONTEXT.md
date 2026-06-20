# SmartBOM 위키 — 네비게이션 가이드

작업에 맞는 위키 문서를 빠르게 찾기 위한 가이드.

## 작업별 안내

| 하려는 작업 | 읽을 문서 |
|------------|----------|
| BOM 항목 검토 및 가격 산정 방식 이해 | [BOM](topics/bom.md) |
| 협력사 견적요청 작업 | [RFQ](topics/rfq.md) |
| 견적서 생성 또는 이메일 발송 수정 | [견적서](topics/estimate.md) |
| 발주 추적 또는 비교 | [발주 관리](topics/purchase-orders.md) |
| 선적 진행/분할 배정, AWB·Invoice 첨부, 6단계 흐름, PCB 선적 그룹·상업송장 생성기 작업 | [물류/선적](topics/shipment.md) |
| 마스터딜러(2단 중개) 견적/발주/물류, parent_mb_no, 마진, 소속 작업 | [마스터딜러](topics/master-dealer.md) |
| 관리자 랜딩 페이지 또는 견적 목록 변경 | [견적관리](topics/quote-management.md) |
| 인증 또는 API 호출 디버깅 | [서비스 & API](topics/services-api.md) |
| 라우트 추가 또는 역할 권한 변경 | [라우팅 & 인증](topics/routing-auth.md) |
| 레이아웃, 네비게이션, 공유 컴포넌트 수정 | [UI 기반](topics/ui-foundation.md) |
| PCB 제작 견적 조회/검토, BOM·PCB 모드 토글 작업 | [PCB 검토](topics/pcb-review.md) |
| PCB 협력사 견적요청/선정/발주/EQ 승인·생산/물류 작업 | [PCB 협력사 흐름](topics/pcb-partner-order.md) |
| PCB USD 통화/환율 박제, 환율 설정 작업 | [USD 다중통화 박제](concepts/usd-currency-stamping.md) |
| BOM 기능을 PCB로 복제하거나 새 도메인 추가 검토 | [BOM→PCB 미러링](concepts/bom-pcb-mirroring.md) |
| 가격/마진 로직 이해 | [가격 계층](concepts/price-hierarchy.md) |
| 세트/예비수량, 주문수량(qty) 의미 관련 작업 | [세트수량 박제](concepts/set-quantity-stamping.md) |
| 사용자 역할과 접근 권한 이해 | [역할 기반 접근](concepts/role-based-access.md) |
| 2단 중개 격리·마진 박제 패턴 이해 | [마스터딜러 중개 구조](concepts/master-dealer-intermediation.md) |
| 로그인/SSO 문제 디버깅 | [SSO 인증](concepts/sso-auth.md) |

## 아키텍처 개요

```
[SamplePCB PHP 백엔드] ←SSO→ [SmartBOM Vue 앱] ←REST→ [검색 서버 API]
                                      │
                    ┌─────────────────┼──────────────────┐
                    │                 │                   │
              견적관리 흐름       주문관리 흐름       공통 인프라
              ├─ BomReviewList    ├─ ShopOrderList    ├─ Services
              ├─ BomReview        ├─ BomOrder         ├─ Router/Auth
              ├─ RFQ*             ├─ PurchaseOrder*   ├─ UI Foundation
              └─ Estimate*        └─ Comparison       └─ Types
```

## 주요 환경 변수

- `VITE_SEARCH_SERVER_URL` — 검색/데이터 서버 (REST API)
- `VITE_SAMPLEPCB_URL` — SamplePCB PHP 백엔드 (인증 + 레거시 양식)

## 파일 구조

```
src/
├── components/
│   ├── bom/          → 9개 컴포넌트 (테이블, 모달, 패널)
│   ├── estimate/     → 2개 컴포넌트 (인쇄 + 이메일 모달)
│   ├── rfq/          → 3개 컴포넌트 (테이블, 카드, 비교)
│   └── ui/           → 3개 컴포넌트 (토스트, 셀렉트, 숫자입력)
├── composables/      → 5개 컴포저블 (다크모드, 리사이즈, 스크롤, 토스트, 사용자)
├── layouts/          → DefaultLayout (사이드바 + 상단바 + 콘텐츠)
├── router/           → 라우트 설정 + 가드
├── services/         → 인증, fetch, 쿠키, 가격 계산
├── types/            → TypeScript 타입 (auth, bom)
├── utils/            → 상태 뱃지 스타일링
└── views/            → 15개 페이지 컴포넌트
```
