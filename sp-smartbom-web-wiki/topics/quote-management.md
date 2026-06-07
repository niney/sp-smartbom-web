# 견적관리

## Purpose

견적관리는 SmartBOM 사이드 네비의 카테고리(메뉴 그룹) 이름이다. 자식으로 BOM 검토(`/bom-review`)와 RFQ 내역(`/rfq-history`)을 묶는다. 카테고리를 클릭하면 첫 번째 자식인 BOM 검토 목록으로 진입하며, 이 화면이 ADMIN 사용자의 기본 랜딩 페이지이다.

> 과거에는 `/quote` 경로의 `QuoteManagement.vue`가 별도 견적 목록 페이지로 존재했으나, `BomReviewList.vue`와 사실상 동일 데이터/구조라 폐기되었다. 모든 진입은 `/bom-review`로 통합.

## Architecture

**주요 파일:**
- `src/views/BomReviewList.vue` — 견적관리 카테고리의 실질적 랜딩 (라우트: `/bom-review`, ADMIN 기본)
- `src/views/ShopOrderList.vue` — BOM 발주용 G5 쇼핑몰 주문 목록 (라우트: `/shop-order`)
- `src/views/OrderManagement.vue` — 주문관리 랜딩 (라우트: `/order`)

**BomReviewList**가 견적 목록의 단일 진실 공급원이다. 다중 선택 삭제, 결제 상태(`odReceiptPrice`) 표시, 토스트/확인 다이얼로그를 갖춘다.

**ShopOrderList**는 G5 쇼핑몰 시스템(`g5_shop_order` 테이블)의 주문을 표시하며, SmartBOM 견적 시스템과 레거시 이커머스 주문 시스템 간의 연결 역할을 한다.

## Talks To

- **검색 서버 API:**
  - `GET /api/spEstimates/_search` — 페이지네이션 견적 목록 (BomReviewList)
  - `GET /api/g5ShopOrders/_search` — G5 쇼핑몰 주문 목록 (ShopOrderList)
- **SamplePCB URL:**
  - `window.open`으로 `/shop/estimate_form.php` — 레거시 견적서 양식
- **EstimatePrintModal** / **EstimateMailModal** — v2 견적서와 이메일용 내장 모달

## API Surface

BomReviewList 테이블 화면에서 제공하는 정보:
- 견적번호, 고객 정보 (이름, 전화번호, 이메일), 견적명
- 항목수, 금액 (총액 + 최종액), 상태 뱃지, 결제 상태, 날짜
- 액션 버튼: 상세보기 (BOM 검토 상세), 견적서 (레거시), 견적서(v2) (인쇄 모달), 메일 (이메일 모달)
- 다중 선택 삭제 (결제 완료 건 포함 시 2단계 확인)

**ShopOrderList 제공 정보:**
- G5 주문 목록: 주문 ID, 고객 정보, 상품 정보, 금액, 상태, 날짜
- `BomOrder` 화면으로 이동하여 주문 레벨 BOM 관리

## Data

**Estimate 타입** (뷰 내부 정의):
```typescript
interface Estimate {
  id: number; itId: string; itName: string; status: string;
  expectedDelivery: string; totalAmount: number; finalAmount: number;
  itemCount: number; writeDate: string; mbName: string; mbEmail: string;
  odReceiptPrice: number | null; ...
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

- **`/quote` 라우트 폐기:** `QuoteManagement.vue`는 `BomReviewList.vue`와 같은 API(`/api/spEstimates/_search`)·같은 테이블·같은 모달을 사용하던 중복 페이지였다. 정리 후 `/` 진입과 ADMIN 기본 라우트(`ROLE_DEFAULT_ROUTE`)는 모두 `/bom-review`로 변경.
- **카테고리 명칭 유지:** 사이드 네비의 부모 메뉴명은 여전히 "견적관리"이며, 실제 진입은 자식 첫 번째인 BOM 검토로 위임.
- **레거시 + 신규 견적서 흐름:** 기존 PHP 견적서 양식과 새로운 Vue 인쇄 모달을 모두 접근 가능하게 하여 점진적 마이그레이션 지원.

## Gotchas

- 상태값을 `.toUpperCase()`로 표시하는데, 한국어 상태 문자열에는 실질적 효과가 없다.
- 사이드 네비의 부모 메뉴 "견적관리"는 `/bom-review`로 라우팅되므로, BOM 검토 진입 시 부모/자식 메뉴가 동시에 활성화된다(의도된 동작).

## Sources

- `src/views/BomReviewList.vue`
- `src/views/ShopOrderList.vue`
- `src/views/OrderManagement.vue`
- `src/router/index.ts`
- `src/components/SideNav.vue`
- `src/types/auth.ts`
