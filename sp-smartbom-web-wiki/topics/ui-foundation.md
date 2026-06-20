# UI 기반

## Purpose

UI 기반은 모든 기능 모듈에서 사용되는 공유 레이아웃 컴포넌트, 재사용 가능한 UI 프리미티브, 컴포저블 유틸리티, 스타일링 인프라를 제공한다. 애플리케이션 전체의 시각적 프레임워크와 인터랙션 패턴을 구축한다.

## Architecture

**주요 파일:**

레이아웃:
- `src/layouts/DefaultLayout.vue` — 메인 레이아웃: 고정 사이드바 (240px) + 상단바 + 콘텐츠 영역
- `src/components/SideNav.vue` — 역할·앱 모드(BOM/PCB)별로 필터링된 메뉴 항목이 있는 좌측 사이드바 네비게이션
- `src/components/TopBar.vue` — BOM/PCB 모드 토글, 사용자 메뉴, 다크모드 토글이 있는 상단 헤더바

UI 컴포넌트:
- `src/components/ui/ToastMessage.vue` — 글로벌 토스트 알림 컴포넌트
- `src/components/ui/SelectBox.vue` — 커스텀 드롭다운 셀렉트 컴포넌트
- `src/components/ui/NumberInput.vue` — 숫자 입력 컴포넌트

컴포저블:
- `src/composables/useAppMode.ts` — BOM/PCB 앱 모드 전역 상태 (localStorage 저장)
- `src/composables/useDarkMode.ts` — localStorage 저장 방식의 다크모드 토글
- `src/composables/useResizePanel.ts` — 포인터 이벤트 기반 드래그 가능한 분할 패널 리사이저
- `src/composables/useScrollSync.ts` — 이중 테이블 레이아웃용 스크롤 동기화 + 행 높이 매칭
- `src/composables/useToast.ts` — 글로벌 토스트 상태 관리 (3초 자동 해제)

스타일링:
- `src/utils/statusStyle.ts` — 상태 문자열 → Tailwind 뱃지 클래스 매핑
- `src/style.css` — 글로벌 스타일 (`main.ts`에서 import)
- Tailwind CSS v4 (`@tailwindcss/vite` 플러그인 사용)

## Talks To

- **모든 뷰 컴포넌트**가 이 레이아웃과 유틸리티를 사용
- **useCurrentUser** — SideNav와 TopBar가 메뉴 필터링과 표시를 위해 사용자 상태 읽기
- **useAppMode** — SideNav(모드별 메뉴 소스 선택)와 TopBar(모드 토글)가 공유. PCB 모드는 [pcb-review](pcb-review.md) 화면으로 연결
- **cookieService** — BOM 화면들이 패널 상태 저장에 쿠키 사용 (UI 컴포넌트 자체는 아님)

## API Surface

### SideNav
- 앱 모드(`useAppMode`)에 따라 메뉴 소스 전환:
  - BOM 모드: 견적관리 그룹(BOM 검토, RFQ 내역), 주문관리 그룹(BOM 발주, 발주 내역, 물류/선적), 설정 그룹(마스터딜러 소속)
  - PCB 모드: 견적관리 그룹(PCB 검토, PCB 견적내역), 주문관리 그룹(PCB 주문내역, PCB 발주 내역, 물류/선적), 설정 그룹(환율 설정) — [pcb-review](pcb-review.md)·[pcb-partner-order](pcb-partner-order.md)
  - 메뉴 문구 변경(2026-06-18): 'PCB RFQ 내역'→'PCB 견적내역', 'PCB 발주'→'PCB 주문내역'
- **PCB '내 차례' 배지:** PCB 모드 진입·라우트 변경 시 `GET /api/spPcbPartnerOrderDocs/myTurnCount`를 조회해 'PCB 발주 내역' 항목 우측에 EQ 처리 대기 건수 배지를 표시한다(0이면 숨김). → [pcb-partner-order](pcb-partner-order.md)
- 역할(`UserRole`) 필터링: 자식 메뉴를 역할로 필터링 후 자식이 없는 그룹은 숨김
- 라우트 경로별 활성 상태 감지 — 일부 메뉴만 이름별 special case(BOM 검토, BOM 발주 등 하위 상세 경로 때문), 나머지는 자기 path prefix 디폴트 매칭. BOM/PCB 양쪽에 같은 이름의 메뉴('물류/선적')가 있으므로 isActive에 이름 기반 분기를 추가하면 모드 간 충돌한다 — path 기준을 유지할 것

### TopBar
- BOM/PCB 모드 토글 (세그먼트 버튼) — `switchMode`가 `setMode` 후 **역할별** 모드 기본 경로로 이동: ADMIN은 `/bom-review`·`/pcb-review`, 비관리자(협력사·마스터딜러)는 `MODE_DEFAULT_PATH_PARTNER`(`/rfq-history`·`/pcb-rfq-history`)
- 사용자 정보 표시 (이름 드롭다운)
- 로그아웃 액션
- 다크모드 토글

### useAppMode
- `mode: Ref<AppMode>` — 현재 앱 모드 (`'BOM' | 'PCB'`)
- `setMode(next: AppMode): void` — 모드 전환
- `localStorage.app_mode`에 저장, `watch`로 자동 동기화. 저장값이 `'PCB'`가 아니면 BOM으로 기본 설정

### useDarkMode
- `isDark: Ref<boolean>` — 현재 테마 상태
- `toggleDark(): void` — 테마 전환
- `localStorage.theme`에 저장, `<html>`에 `.dark` 클래스 적용

### useResizePanel
- `originWidthPercent: Ref<number>` — 좌측 패널 너비 (18-80%)
- `isResizing: Ref<boolean>` — 드래그 상태
- `containerRef: Ref<HTMLElement>` — 측정 대상 컨테이너
- `onDividerPointerDown(e)` — 리사이즈 시작 핸들러

### useScrollSync
- 원본/결과 패널 간 스크롤 동기화
- DOM 측정 + `nextTick`을 활용한 행 높이 매칭 (`syncRowHeights`)
- 확장/축소가 연동되는 펼침 가능한 행

### useToast
- `toast: Ref<Toast | null>` — 현재 토스트 (메시지 + 타입)
- `showToast(message, type)` — 토스트 표시, 3초 후 자동 해제

### statusStyle
- 한국어 상태 문자열을 정규식으로 Tailwind 뱃지 클래스에 매핑:
  - 빨강: 취소/반려/환불
  - 초록: 완료, 발주 확정
  - 보라: 견적완료
  - 파랑: 발주, 견적요청, 진행
  - 하늘: 견적접수
  - 노랑: 준비
  - 남색: 배송, 입금

## Data

- 다크모드: `localStorage.theme` (`'dark'` | `'light'`)
- 앱 모드: `localStorage.app_mode` (`'BOM'` | `'PCB'`, 기본 BOM)
- 토스트: 모듈 레벨 싱글톤 `ref<Toast | null>`
- 리사이즈 패널: 기본 좌측 42%, 최소 18%, 최대 80%

## Key Decisions

- **Tailwind CSS v4 + Vite 플러그인:** PostCSS 설정 없이 최신 Tailwind와 Vite 퍼스트클래스 통합 사용.
- **공유 상태용 모듈 레벨 싱글톤:** `useDarkMode`, `useToast`, `useCurrentUser`, `useAppMode` 모두 모듈 스코프 ref 사용 — Pinia/Vuex 없이 사실상 글로벌 스토어.
- **모드 전환 = 메뉴 교체 + 라우트 이동:** BOM/PCB 모드는 라우트 가드가 아닌 UI 레벨(SideNav 메뉴 소스, TopBar 토글 시 기본 경로 push)에서만 분기 — 모드와 무관하게 URL 직접 접근은 가능.
- **리사이즈에 포인터 이벤트 사용:** 마우스 이벤트 대신 `pointerdown/pointermove/pointerup` 사용으로 터치 입력 지원.
- **한국어 상태 정규식 매칭:** 정규식 패턴으로 한국어 상태 문자열을 매칭하며, 우선순위 순서 적용 (취소가 발주보다 먼저 매칭).
- **FontAwesome 아이콘:** `@fortawesome/vue-fontawesome`으로 트리쉐이킹된 솔리드 아이콘 사용, `main.ts`에서 전역 등록.
- **무거운 라이브러리 지연 로딩(코드 스플릿):** 상업송장 PDF 생성에 쓰는 `jspdf`·`html2canvas-pro`(Tailwind v4 oklch 지원 포크)는 번들이 커서, `InvoiceEditorModal`을 `defineAsyncComponent`+`v-if`로 열 때만 마운트해 별도 청크로 분리한다(`ShipmentPanel`에서). 설치는 `npm i --legacy-peer-deps`. → [물류/선적](shipment.md)·[pcb-partner-order](pcb-partner-order.md)

## Gotchas

- `useScrollSync`가 `offsetHeight`로 DOM 높이를 측정한다 — 빈번한 호출 시 레이아웃 스래싱이 발생할 수 있음. `nextTick`으로 읽기/쓰기를 배치.
- 리사이즈 패널의 정리(`onBeforeUnmount`)가 전역 이벤트 리스너를 제거한다 — `v-if`로 조건부 렌더링 시 unmount가 트리거되지 않으면 리스너가 누수될 수 있음.
- `statusStyle`의 정규식 순서가 중요 — `발주 확정`이 `발주`보다 먼저, `견적완료`가 일반 패턴보다 먼저 매칭되어야 함.
- Pinia/Vuex 없음 — 모든 상태 관리가 컴포저블 싱글톤과 컴포넌트 로컬 ref로 처리됨.

## Sources

- `src/layouts/DefaultLayout.vue`
- `src/components/SideNav.vue`
- `src/components/TopBar.vue`
- `src/components/ui/ToastMessage.vue`
- `src/components/ui/SelectBox.vue`
- `src/components/ui/NumberInput.vue`
- `src/composables/useAppMode.ts`
- `src/composables/useDarkMode.ts`
- `src/composables/useResizePanel.ts`
- `src/composables/useScrollSync.ts`
- `src/composables/useToast.ts`
- `src/utils/statusStyle.ts`
- `src/main.ts`
- `src/App.vue`
- `src/style.css`
