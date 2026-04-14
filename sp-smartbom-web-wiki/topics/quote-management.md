# 견적관리

## Purpose

견적관리는 SmartBOM 애플리케이션의 관리자 랜딩 페이지이자 주요 진입점이다. 모든 고객 견적의 페이지네이션 목록을 제공하며, BOM 검토, 레거시 견적서, v2 견적서 인쇄, 이메일 발송으로의 빠른 접근을 지원한다. ADMIN 사용자의 기본 라우트이다.

## Architecture

**주요 파일:**
- `src/views/QuoteManagement.vue` — 견적관리 메인 페이지 (라우트: `/quote`, ADMIN 기본)
- `src/views/ShopOrderList.vue` — BOM 발주용 G5 쇼핑몰 주문 목록 (라우트: `/shop-order`)
- `src/views/OrderManagement.vue` — 주문관리 랜딩 (라우트: `/order`)

**QuoteManagement**는 `BomReviewList.vue`와 구조적으로 동일하다 — 같은 API 호출, 같은 테이블 레이아웃, 같은 모달. 페이지 제목만 다름.

**ShopOrderList**는 G5 쇼핑몰 시스템(`g5_shop_order` 테이블)의 주문을 표시하며, SmartBOM 견적 시스템과 레거시 이커머스 주문 시스템 간의 연결 역할을 한다.

## Talks To

- **검색 서버 API:**
  - `GET /api/spEstimates/_search` — 페이지네이션 견적 목록
  - `GET /api/g5ShopOrders/_search` — G5 쇼핑몰 주문 목록 (ShopOrderList)
- **SamplePCB URL:**
  - `window.open`으로 `/shop/estimate_form.php` — 레거시 견적서 양식
- **EstimatePrintModal** / **EstimateMailModal** — v2 견적서와 이메일용 내장 모달

## API Surface

테이블 화면에서 제공하는 정보:
- 견적번호, 고객 정보 (이름, 전화번호, 이메일), 견적명
- 항목수, 금액 (총액 + 최종액), 상태 뱃지, 날짜
- 액션 버튼: 상세보기 (BOM 검토), 견적서 (레거시), 견적서(v2) (인쇄 모달), 메일 (이메일 모달)

**ShopOrderList 제공 정보:**
- G5 주문 목록: 주문 ID, 고객 정보, 상품 정보, 금액, 상태, 날짜
- `BomOrder` 화면으로 이동하여 주문 레벨 BOM 관리

## Data

**Estimate 타입** (뷰 내부 정의):
```typescript
interface Estimate {
  id: number; itId: string; itName: string; status: string;
  expectedDelivery: string; totalAmount: number; finalAmount: number;
  itemCount: number; writeDate: string; mbName: string; mbEmail: string; ...
}
```

**G5ShopOrder 타입** (ShopOrderList):
```typescript
interface G5ShopOrder {
  odId: number; mbId: string; odName: string; odStatus: string;
  odCartPrice: number; itId: string; memberName: string; ...
}
```

## Key Decisions

- **중복된 목록 화면:** `QuoteManagement`과 `BomReviewList`는 동일한 코드임에도 의도적으로 분리 — 서로 다른 네비게이션 맥락(견적관리 vs BOM 검토)을 서비스.
- **레거시 + 신규 견적서 흐름:** 기존 PHP 견적서 양식과 새로운 Vue 인쇄 모달을 모두 접근 가능하게 하여 점진적 마이그레이션 지원.

## Gotchas

- `QuoteManagement.vue`와 `BomReviewList.vue`의 코드 중복이 거의 100%이다. 한쪽 수정 시 다른 쪽에도 적용 필요.
- 상태값을 `.toUpperCase()`로 표시하는데, 한국어 상태 문자열에는 실질적 효과가 없다.

## Sources

- `src/views/QuoteManagement.vue`
- `src/views/BomReviewList.vue`
- `src/views/ShopOrderList.vue`
- `src/views/OrderManagement.vue`
