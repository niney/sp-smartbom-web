# 서비스 & API

## Purpose

서비스 레이어는 SmartBOM의 모든 백엔드 통신과 비즈니스 로직 유틸리티를 제공한다. 인증, 인증된 API 요청, 쿠키 관리, 가격 계산 로직을 처리한다. 모든 화면이 데이터 접근과 비즈니스 규칙을 위해 이 레이어에 의존한다.

## Architecture

**주요 파일:**
- `src/services/authService.ts` — JWT 토큰 생명주기 (발급, 저장, 갱신, 로그인 리다이렉트)
- `src/services/fetchService.ts` — 인증된 fetch 래퍼 (`authFetch`)
- `src/services/cookieService.ts` — 브라우저 쿠키 읽기/쓰기 유틸리티
- `src/services/priceService.ts` — 가격 계산 엔진 (마진, MOQ, 가격 단계, 오버라이드). 세트수량은 더 이상 여기서 파생 계산하지 않음 — 호출자(BomReview `applySetQuantities`)가 수량 자체에 박제
- `src/services/uploadService.ts` — 외부 파일서버 익명 업로드 + 다운로드 URL (BOM 발주 첨부, 선적 AWB/Invoice)
- `src/services/shipmentService.ts` — 선적 보드/진행 API + DTO 매핑 ([물류/선적](shipment.md) 전용). BOM 보드(`getShipmentBoard`/`createShipment`/`reassignShipmentItems`), PCB **선적 그룹**(`getShipmentGroups`/`getShipmentPool`/`createShipmentGroup`/`getShipmentGroupBoard`/`addGroupOrders`/`removeGroupOrder`/`deleteShipmentGroup`/`createGroupShipment`/`reassignGroupShipmentDocs`/`deleteGroupShipment`), **상업송장 생성기**(`getInvoiceDraft`/`saveInvoiceDraft`/`renderInvoiceXlsx`→Blob)를 함께 제공하고 진행 저장/삭제(`saveShipmentProgress`/`deleteShipment`)는 BOM/PCB 공용. 구 PCB per-doc 함수(`getPcbShipmentBoard`/`createPcbShipment`)는 그룹 모델 전환으로 제거

## Talks To

- **SamplePCB 백엔드** (`VITE_SAMPLEPCB_URL`):
  - `GET /api/login` — 쿠키 기반 SSO 로그인으로 JWT 토큰 획득
  - `/bbs/login.php`로 리다이렉트 — 로그인 페이지
  - `/bbs/logout.php`로 리다이렉트 — 로그아웃
- **검색 서버** (`VITE_SEARCH_SERVER_URL`) — 모든 데이터 API 호출이 `authFetch`를 통해 수행. USD 환율(`GET/POST /api/exchangeRate/usd`)은 전용 서비스 래퍼 없이 화면(`ExchangeRateSetting`/`PcbReviewDetail`/`PcbOrderModal`)이 `authFetch`로 직접 호출. 백엔드는 한국수출입은행 API 우선·Config fallback → [pcb-partner-order](pcb-partner-order.md)·[USD 다중통화 박제](../concepts/usd-currency-stamping.md)
- **파일 서버** (`VITE_FILE_SERVER_URL`) — `uploadService`의 익명 업로드(`POST /api/uploadFileByAnonymous`) 및 다운로드(`GET /api/host/{pathToken}`)

## API Surface

### authService
- `ensureAuth(): Promise<string>` — 유효한 JWT 토큰 반환, 필요시 발급/갱신. 세션 없으면 로그인으로 리다이렉트.
- `getToken(): string | null` — 만료되지 않은 저장된 토큰 반환.
- `clearToken(): void` — 저장된 토큰 삭제.
- `redirectToLogin(): void` — 리턴 URL 포함하여 SamplePCB 로그인으로 리다이렉트.

### fetchService
- `authFetch(url, init?): Promise<Response>` — `Authorization: Bearer` 헤더를 추가하는 `fetch` 대체. 401 시 1회 재시도 후 로그인으로 리다이렉트.

### cookieService
- `getCookie(name): string | null` — 쿠키 값 읽기.
- `setCookie(name, value, maxAge?)` — 쿠키 설정 (기본: 1년, SameSite=Lax).

### priceService (18개 내보내기 함수)
주요 함수:
- `formatPrice(price)` — 로케일 포맷 가격 문자열
- `getPriceOptions(item)` — 정렬된 가격 목록 (Cut Tape 우선)
- `findMatchingPriceStep(item, qty)` — 수량에 맞는 최적 가격 단계
- `updateItemQty(item, qty)` — 수량 변경 시 가격 재계산
- `applyPackageSelection(item, price)` — 다른 패키지로 전환
- `getSalePrice(item, globalMarginRate?)` — 마진 계층이 적용된 최종 판매가
- `getQuantityMultiplier(set?, spare?)` — 세트+예비수량 배수 (호출자가 수량 산출 시 사용)
- `calculateMarginSummary(items, selected, globalMarginRate?)` — 집계 마진 통계. `selectedPrice.qty` × 단가/판매가의 단순 합 — 세트수량 파라미터 없음 (9d7bb87에서 제거)

제거된 함수 (9d7bb87, 세트수량 박제 전환): `getEffectiveQty`, `getSetAwareCostTotal`, `getSetAwarePrice`, `getSetAwareSalePrice` — 세트수량을 즉석에서 파생 계산하던 계열. 이제 BomReview의 `applySetQuantities`가 행 수량을 `max(BOM수량 × (세트+예비), MOQ)`로 일괄 재설정하고, 모든 소계·합계·마진은 박제된 수량으로 단순 계산한다.

### uploadService
- `uploadBomFile(file)` — BOM 발주 첨부 업로드 (`serviceType='bom'`). BomOrder/PurchaseOrderHistory(+Partner), PCB 발주(`PcbOrderModal`), **PCB EQ/Working 첨부(`PcbEqPanel`)** 가 공유.
- `uploadShipmentFile(file)` — 선적 AWB/Invoice 업로드 (`serviceType='bom_shipment'`).
- `getBomFileDownloadUrl(pathToken)` / `getShipmentFileDownloadUrl` — pathToken 기준 다운로드 URL (serviceType 무관, 동일 패턴).
- 내부 공용 `uploadFileByAnonymous(file, serviceType)`로 serviceType만 분기 — 호출자별 분류가 섞이지 않게 격리.

## Data

**토큰 저장:** `sessionStorage`에 `smartbom_token`과 `smartbom_token_expiry` 키 사용. 실제 만료 30초 전 버퍼 적용.

**인증 흐름:**
1. `ensureAuth()`가 sessionStorage에서 유효한 토큰 확인
2. 만료/없으면 `GET /api/login`을 `credentials: include`로 호출 (기존 PHP 세션 쿠키 사용)
3. 로그인 실패 시 SamplePCB 로그인 페이지로 리다이렉트
4. 동시 인증 요청은 `pendingAuth` 프로미스로 중복 방지

**가격 계층:** `priceOverride.unitPrice` > `itemMarginRate` > `globalMarginRate` > 원가 `costPrice`

## Key Decisions

- **세션 기반 SSO:** 자체 로그인 없이 SamplePCB의 PHP 세션을 쿠키 기반 `/api/login` 엔드포인트로 활용한다.
- **sessionStorage의 JWT:** 토큰이 탭별로 저장되어(sessionStorage, localStorage 아님) 각 탭이 독립적으로 인증한다.
- **401 시 단일 재시도:** `authFetch`가 토큰 갱신을 1회 시도한 후 포기하고 리다이렉트. 일반적인 토큰 만료를 무한 루프 없이 처리.
- **순수 함수 가격 서비스:** 모든 가격 계산이 클래스 메서드가 아닌 상태 없는 유틸리티 함수. 테스트와 조합이 용이.
- **세트수량 박제 — 수량이 단일 진실 (9d7bb87):** 세트/예비수량을 가격 계산마다 곱해주던 `getSetAware*` 파생 계산 계열을 제거. 세트수량 변경 시점에 행 수량(`selectedPrice.qty`)에 한 번 반영(박제)하고, 이후 모든 계산은 그 수량을 그대로 신뢰한다 — 파생 계산과 저장값의 불일치 가능성 제거.
- **Cut Tape 우선 정렬:** 소량 패키징 선호라는 비즈니스 요구를 반영하여 패키지 옵션에서 Cut Tape를 먼저 배치.

## Gotchas

- `ensureAuth()`가 리다이렉트 중 `new Promise(() => {})`(절대 resolve되지 않는 프로미스)를 반환한다 — 호출자가 멈추는 것이 의도된 동작.
- `authFetch`는 401 이외의 에러를 throw하지 않는다 — 호출자가 직접 `res.ok`를 확인해야 한다.
- 쿠키 `maxAge` 기본값이 1년 — UI 설정 쿠키가 장기간 유지된다.
- `priceService`에 복잡한 가격 로직과 다양한 엣지 케이스가 있지만 유닛 테스트가 없다.
- 저장된 `qty`(`sp_estimate_item.qty` / `selected_price.qty`)의 의미가 저장 주체에 따라 다르다 — vueline 저장본은 BOM 수량, 관리자(SmartBOM) 저장본은 박제된 실제 주문 수량. 구버전(수량 미박제) 문서는 BomReview에서 안내 배너 + [수량 일괄 반영]으로 마이그레이션한다.

## Sources

- `src/services/authService.ts`
- `src/services/fetchService.ts`
- `src/services/cookieService.ts`
- `src/services/priceService.ts`
- `src/services/uploadService.ts`
