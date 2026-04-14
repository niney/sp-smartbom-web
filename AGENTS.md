# SmartBOM Web

전자부품 BOM 분석, 가격 산정, 협력사 견적요청(RFQ), 발주 관리 Vue 3 애플리케이션.

## 세션 시작

작업 전 sp-smartbom-web-wiki/CONTEXT.md를 읽어 프로젝트 구조와 작업별 참조 문서를 파악하세요.

작업 영역별 참조:
- BOM 검토/가격: `sp-smartbom-web-wiki/topics/bom.md`, `sp-smartbom-web-wiki/concepts/price-hierarchy.md`
- 견적요청(RFQ): `sp-smartbom-web-wiki/topics/rfq.md`
- 견적서: `sp-smartbom-web-wiki/topics/estimate.md`
- 발주 관리: `sp-smartbom-web-wiki/topics/purchase-orders.md`
- 견적관리: `sp-smartbom-web-wiki/topics/quote-management.md`
- 인증/API: `sp-smartbom-web-wiki/topics/services-api.md`, `sp-smartbom-web-wiki/concepts/sso-auth.md`
- 라우팅/권한: `sp-smartbom-web-wiki/topics/routing-auth.md`, `sp-smartbom-web-wiki/concepts/role-based-access.md`
- UI/레이아웃: `sp-smartbom-web-wiki/topics/ui-foundation.md`

위키 문서가 개요를 제공하지만, 구체적인 구현 수정 시에는 해당 소스 파일을 직접 읽으세요.

## 환경

- `VITE_SEARCH_SERVER_URL` — 검색/데이터 서버 API
- `VITE_SAMPLEPCB_URL` — SamplePCB PHP 백엔드 (인증 + 레거시)
- 기본 경로: `/smartbom/`
- 개발 서버: `npm run dev`
