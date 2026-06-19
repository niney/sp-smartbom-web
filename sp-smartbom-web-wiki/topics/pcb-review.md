# PCB 검토 (PCB Review)

## Purpose

PCB 검토 모듈은 BOM(부품) 견적과 별개로, 고객이 SamplePCB 쇼핑몰에서 등록한 PCB 제작 견적(장바구니)을 관리자가 조회·검토하고 견적서를 인쇄하는 기능을 담당한다. 상단바의 BOM/PCB 모드 토글을 통해 기존 BOM 워크플로와 분리된 별도 모드로 동작하며, 레거시 PHP 견적서(`estimate_form_ca10.php`)를 Vue 화면으로 이식한 것이 출발점이다.

처음(2026-06-08)에는 읽기 전용 조회였으나, 이후 상세 화면이 **PCB 협력사 흐름의 관리자 진입점**으로 확장됐다(2026-06-11): 협력사 견적요청 → 견적 현황 → 선정/취소 → 발주까지 이 화면에서 시작한다. 협력사 흐름 자체는 [PCB 협력사 흐름](pcb-partner-order.md)이 담당한다.

## Architecture

**주요 파일:**
- `src/views/PcbReview.vue` — PCB 검토 리스트 페이지 (라우트: `/pcb-review`). 쇼핑몰 장바구니(`g5ShopCarts`) 목록을 페이지네이션 테이블로 표시. 아이템 컬럼은 itName 대신 **PCB 파일명 다운로드 링크**(`resolveFileName`, itName 폴백)가 메인이고, 카트 상태(`ctStatus`) 컬럼은 제거되어 견적상태(`itemEstimateStatus`=it_24)만 표시한다
- `src/views/PcbReviewDetail.vue` — PCB 검토 상세 페이지 (라우트: `/pcb-review/:itId`). 메타 카드, 주문자/상품 담당자, PCB 스펙, 요청사항, 가격 요약, 배송·파일 정보 + **협력사 견적요청 버튼(`include-master-dealers`로 MD도 후보), 협력사 견적 현황 카드(USD 배지·선정/취소·발주), 선정 시 환율 자동조회→환산 KRW 미리보기, PCB 발주 현황 카드, 견적상태(it_24) SelectBox** → [PCB 협력사 흐름](pcb-partner-order.md)·[USD 다중통화 박제](../concepts/usd-currency-stamping.md)
- `src/views/PcbShopOrder.vue` — PCB 발주 목록 (라우트: `/pcb-shop-order`). 고객 주문(g5_shop_order, `caId=10`) 목록 — `ShopOrderList`의 PCB 판. 상세보기→PcbReviewDetail, 견적서 모달 공용
- `src/components/pcb/PcbEstimatePrintModal.vue` — 견적서 인쇄 모달. A4 인쇄용 견적서(수신/발신, 스펙 표, 금액 요약, 결제계좌)를 렌더링하고 `window.print()` 실행
- `src/types/pcbCart.ts` — `PcbCartDetail` 타입(`it24` 포함), `SPEC_ROWS` 스펙 행 정의, 표시 헬퍼 함수
- `src/composables/useAppMode.ts` — BOM/PCB 앱 모드 싱글톤 상태 (localStorage `app_mode` 키로 영속)

**모드 토글:** `src/components/TopBar.vue`의 BOM/PCB 세그먼트 버튼으로 전환. 전환 시 `setMode()` 호출 후 **역할별** 기본 경로로 라우팅한다(ADMIN: `/bom-review`·`/pcb-review`, 비관리자: `/rfq-history`·`/pcb-rfq-history`). `src/components/SideNav.vue`는 `mode` 값에 따라 BOM 메뉴와 PCB 메뉴(견적관리: PCB 검토·PCB 견적내역 / 주문관리: PCB 주문내역·PCB 발주 내역·물류/선적 / 설정: 환율 설정)를 교체 렌더링한다. PCB 발주 내역 항목엔 EQ '내 차례' 카운트 배지가 붙는다(`myTurnCount`). 메뉴 문구는 2026-06-18에 'PCB RFQ 내역→PCB 견적내역', 'PCB 발주→PCB 주문내역'으로 변경됐다.

**진입 흐름:** 리스트의 각 행에서 `상세보기`(라우터 이동)와 `견적서`(모달 즉시 열기) 두 가지 액션을 제공한다. 견적서 모달은 리스트·상세·PCB 발주 목록에서 동일 컴포넌트를 재사용한다.

## Talks To

- **검색 서버 API** (`VITE_SEARCH_SERVER_URL`):
  - `GET /api/g5ShopCarts/_search?page={p}&size={s}` — PCB 장바구니 목록 (페이지네이션, 회원·아이템·담당자 정보 조인, `file`=it_2 포함)
  - `GET /api/g5ShopCarts/byItId/{itId}` — 아이템 ID 기준 카트 상세 + PCB 스펙 + 가격 합계 조회
  - `POST /api/g5ShopCarts/byItId/{itId}/estimateStatus` — 견적상태(it_24) 수동 변경 (관리자, 견적접수/견적확인중/견적완료)
  - `GET /api/g5ShopOrders/_search?caId=10` — PCB 발주 목록(고객 주문). `caId` 기본값이 백엔드에서 제거되어 BOM(41)/PCB(10)를 프론트가 명시 전달
  - 협력사 견적요청/선정/발주 API → [PCB 협력사 흐름](pcb-partner-order.md)
- **authFetch** (`src/services/fetchService.ts`) — JWT 인증 API 호출
- **statusStyle** (`src/utils/statusStyle.ts`) — 상태 배지 색상 매핑
- 라우트는 `ADMIN` 역할 전용 (`meta.requiredRoles: ['ADMIN']`) — [routing-auth](routing-auth.md) 참고

## API Surface

PCB 검토 모듈이 제공하는 기능:
- **리스트 조회:** 장바구니ID, 주문번호, 회원 정보(이름/연락처/이메일), 아이템(상품명/메이커/모델/업체), 수량, 가격, 카트 상태, 견적상태, 등록일
- **상세 조회:** 견적번호(`Q` + itId), 견적일자, 상태, 카트 ID, 등록수량(`mqty / qty` 표기), 주문자·상품 담당자 카드, PCB 스펙 그리드, 요청사항, 가격 요약, 예상 배송일·파일명
- **견적서 인쇄:** 모달에서 미리보기 후 브라우저 인쇄. 인쇄 CSS(`@media print`)로 모달 본문만 A4에 출력
- **모드 전환:** `useAppMode()`의 `mode` / `setMode(next)` — `'BOM' | 'PCB'`

## Data

**핵심 타입:** `PcbCartDetail` (`src/types/pcbCart.ts`)
- 카트 기본 정보(`ctId`, `itId`, `ctQty`, `ctStatus`, `ctSendCost`), PCB 스펙 30여 필드(`layers`, `pcbThickness`, `material`, `solderMask`, `surfaceFinish` 등), 상품 담당자(`itCompanyName`, `itMemberName`...), 주문자(`name`, `email`, `phone`, `mb1`, `mb2`), 가격 합계(`priceSummary: PriceSummary | null`)

**`PriceSummary`:** `sellPrice`(공급가합계), `vatPrice`(부가세), `sendCost`(배송비), `totalPrice`(총합계) — 계산은 백엔드가 담당하고 프론트는 표시만 한다.

**스펙 행 모델:** `SPEC_ROWS: SpecRow[]`가 단일 진실. 각 행은 `key`(단일 필드) 또는 `composite`(조합 함수, 예: PCB크기 = `width X length`)로 값을 만들고, `showWhen`/truthy 검사로 값이 있는 행만 표시한다. PHP `estimate_form_ca10.php`의 행 순서를 그대로 따른다. 요청사항(`itBasic`)은 `colspan: 4`로 표시되는 특수 행이다.

**표시 헬퍼:** `rowValue`, `isRowVisible`, `resolveCompanyName`(itCompanyName 없으면 `mb1 === '기업'`일 때 `mb2` 폴백 — PHP `estimate_header.php` 동치), `resolveFileName`(경로에서 basename 추출)

**저장:** 모드 선택만 localStorage(`app_mode`)에 저장. 카트/스펙 데이터 자체는 읽기 전용이고, 이 화면에서 시작되는 쓰기(견적요청·선정·it_24 변경·발주)는 전부 [PCB 협력사 흐름](pcb-partner-order.md)의 API로 나간다.

## Key Decisions

- **모드 토글로 도메인 분리:** PCB 검토를 별도 라우트 트리가 아닌 "앱 모드"로 분리해, 사이드 메뉴 전체가 모드에 따라 교체된다. BOM 작업 흐름을 건드리지 않고 신규 도메인을 추가하는 방식.
- **정보 조회 톤 + 액션 카드:** 상세 화면은 커밋 3d066f9에서 "정보 조회 톤"(카드형 요약 레이아웃)으로 재편됐고, 이후 협력사 견적/발주 액션이 별도 카드로 얹혔다 — 스펙 영역은 여전히 편집 없음.
- **상태 표시는 it_24 단일화:** 목록·상세 모두 카트 상태(`ct_status`) 대신 고객 견적상태(`it_24`)를 표시한다(목록의 ct_status 컬럼 제거, 38e6069). 상세 헤더의 SelectBox(공용 `SelectBox.vue`)로 관리자가 직접 변경 가능.
- **파일명이 아이템 식별자:** PCB 건은 itName보다 업로드된 거버 파일명이 실질 식별자라 목록 아이템 컬럼을 파일 다운로드 링크로 교체(a3a874d).
- **선언적 스펙 행:** 30여 개 PCB 스펙 필드를 컴포넌트마다 하드코딩하지 않고 `SPEC_ROWS` 배열 하나로 정의해, 상세 화면과 인쇄 모달이 같은 정의를 공유한다.
- **인쇄 모달 분리:** 견적서 인쇄를 별도 컴포넌트(`PcbEstimatePrintModal`)로 분리해 리스트/상세 양쪽에서 재사용. 인쇄 시 `visibility: hidden` + 본문만 `visible` 처리하는 CSS 기법으로 새 창 없이 현재 페이지에서 인쇄한다.
- **PHP 견적서 동치 이식:** 견적서 레이아웃(스펙 표의 빈 단가 칸, 첫 행에만 수량/합계 표기, 발신처 고정 정보, 결제계좌)은 레거시 PHP 견적서와 시각적 동치를 유지한다.

## Gotchas

- 모달이 열린 상태에서 인쇄하면 페이지 전체가 아닌 견적서 본문만 출력되도록 전역 `@media print`에서 `body *`를 숨긴다. 다른 화면에 전역 인쇄 스타일을 추가할 때 이 모달의 `<style>`(scoped 아님)과 충돌할 수 있다.
- 상세 화면과 인쇄 모달이 같은 `byItId` API를 각각 호출한다 — 상세에서 모달을 열면 동일 데이터를 한 번 더 fetch한다.
- 라우트 파라미터가 `ctId`(카트 PK)가 아니라 `itId`(아이템 ID)다. 견적번호도 `'Q' + itId`로 생성된다.
- `qtyDisplay`는 `mqty`가 있으면 `mqty / qty` 형식으로 두 수량을 함께 표시한다 — 단일 숫자가 아닐 수 있다.
- 발신처 정보(회사명, 대표, 주소, 계좌번호)가 `PcbEstimatePrintModal.vue`에 하드코딩되어 있다. 회사 정보 변경 시 코드 수정이 필요하다.
- `useAppMode`는 모듈 레벨 싱글톤이라 컴포넌트 어디서든 같은 상태를 공유하지만, URL 직접 진입 시 모드와 경로가 어긋날 수 있다(예: BOM 모드 상태에서 `/pcb-review` 북마크 진입 시 사이드 메뉴는 BOM 메뉴가 표시됨).
- 페이징 컨벤션 불일치: `PcbReview`/`PcbRfqHistory`류는 `page=currentPage`(1-base), `PcbShopOrder`/`ShopOrderList`류는 `page=currentPage-1`(0-base)을 보낸다 — 복제 시 원본의 컨벤션을 따라갈 것.

## Sources

- `src/views/PcbReview.vue`
- `src/views/PcbReviewDetail.vue`
- `src/views/PcbShopOrder.vue`
- `src/components/pcb/PcbEstimatePrintModal.vue`
- `src/types/pcbCart.ts`
- `src/composables/useAppMode.ts`
- `src/components/TopBar.vue`
- `src/components/SideNav.vue`
- `src/router/index.ts`
