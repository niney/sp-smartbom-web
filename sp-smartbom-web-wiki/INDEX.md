# sp-smartbom-web 위키

> 전자부품 BOM 분석, 가격 산정, 협력사 견적요청(RFQ), 발주 이행을 관리하는 Vue 3 + TypeScript + Vite 애플리케이션.

## 토픽

| 토픽 | 설명 |
|------|------|
| [BOM (Bill of Materials)](topics/bom.md) | 핵심 모듈: BOM 검토, 부품 매칭, 가격 산정, 마진 관리 |
| [RFQ (견적요청)](topics/rfq.md) | 협력사 견적요청, 회신, 비교 |
| [견적서](topics/estimate.md) | 고객용 견적서 생성 및 이메일 발송 |
| [발주 관리](topics/purchase-orders.md) | 발주 추적, 협력사 이행, 가격 비교 |
| [물류/선적](topics/shipment.md) | 발주서 단위 선적 6단계 진행, N선적·항목 단위 배정, AWB/Invoice 첨부 (별칭: 선적, shipment, 물류, 배송, AWB) |
| [견적관리](topics/quote-management.md) | 관리자 랜딩 페이지 및 견적 목록 |
| [서비스 & API](topics/services-api.md) | 인증, fetch 래퍼, 쿠키, 가격 계산 엔진 |
| [라우팅 & 인증](topics/routing-auth.md) | 라우트 구조, 역할 기반 접근, 사용자 신원 |
| [UI 기반](topics/ui-foundation.md) | 레이아웃, 공유 컴포넌트, 컴포저블, 스타일링 |

## 개념

| 개념 | 설명 |
|------|------|
| [가격 계층](concepts/price-hierarchy.md) | 가격 흐름: 오버라이드 > 개별 마진 > 전체 마진 > 원가 |
| [역할 기반 접근](concepts/role-based-access.md) | 3역할 시스템 (ADMIN, PARTNER, GENERAL) 및 라우트 게이팅 |
| [SSO 인증](concepts/sso-auth.md) | SamplePCB PHP 백엔드와의 쿠키 기반 SSO |

## 빠른 참조

- **기본 경로:** `/smartbom/`
- **API 서버:** `VITE_SEARCH_SERVER_URL` (데이터), `VITE_SAMPLEPCB_URL` (인증 + 레거시)
- **스택:** Vue 3.5, Vue Router 5, TypeScript 5.9, Vite 8, Tailwind CSS 4
- **상태 관리:** 컴포저블 싱글톤 (Pinia/Vuex 없음)
- **인증:** sessionStorage의 JWT, SamplePCB PHP 세션을 통한 SSO

## 최근 변경

- 2026-06-05: **물류/선적** 토픽 신규 추가(발주서당 N선적·항목 단위 배정·6단계 역할 교대 진행). `서비스 & API`에 `uploadService`/`shipmentService`, `라우팅 & 인증`에 `/shipment-tracking`, `역할 기반 접근`에 역할 교대 진행 패턴 반영. `schema.md` 신규 생성.

---

*컴파일: 2026-06-05 | 9개 토픽 | 3개 개념*
