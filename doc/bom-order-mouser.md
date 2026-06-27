# BOM 발주 — Mouser 주문 API 연동 (설계)

유명 외부 공급사(Mouser, Digikey, UniKeyIC…) 중 **Mouser에 실제 주문을 자동 제출**하고, 그 주문번호/상태를 발주 내역에 노출하기 위한 설계 정본.

> 관계: [bom-order.md](./bom-order.md)(발주 흐름·POD/POI) → 본 문서(Mouser 실주문 연동). 외부 공급사 추가 정책은 메모리 `project_required_partner_suppliers`, USD 환율은 [project_pcb_usd_currency] 참조.
> 백엔드 경로: `D:\work\workspace_other\samplepcb_xpse`. 본 문서는 **구현 전 설계**이며 §8 로드맵 순서로 진행한다.

## 0. 목적 / 범위

- 현재 발주는 협력사에게 **발주서(POD)를 만들어 메일/문서로 전달**하는 수동 흐름이다. Mouser는 Order API가 있으므로 **시스템이 직접 카트를 만들고 주문을 제출**할 수 있다.
- 범위: Mouser 1개 공급사. 검색은 이미 구현됨(아래) → **Cart + Order + Order History** 연동을 추가한다.
- 비범위(후속): Digikey/UniKeyIC 자동 주문(공급사별 API 상이), 자동 결제수단 분기.

## 1. 현재 자산 (이미 구현됨)

| 자산 | 위치 | 의미 |
|------|------|------|
| Mouser **검색** API | `MouserSubService` (WebClient, `?apiKey=` 쿼리) | Order/Cart도 **동일 인증·HTTP 패턴** → 그대로 복제 |
| 검색 응답 파서 | `MouserPartsParserSubService` | `MouserPartNumber`를 `PcbPartsPriceSearch.sku`로 저장(:91) |
| 설정 | `ApplicationProperties.Mouser{baseUrl, apiKey}`, `application*.yaml` `mouser.baseUrl=https://api.mouser.com` | Order 키 추가 지점 |
| Mouser = 필수 협력사 | mbNo **6253**, 견적 비교탭 "외부" 배지 | 발주 대상 협력사로 이미 존재 |
| 발주서 모델 | `sp_partner_order_document(POD)` × `sp_partner_order_item(POI)` | "협력사별 발주서 = POD" → Mouser 주문 1건에 매핑 |
| USD 환율 박제 | `ExchangeRateService` ([project_pcb_usd_currency]) | Mouser는 USD 결제 → 환율 인프라 보유 |
| WebClient/OAuth 비교 | Digikey=OAuth2(`DigikeySubService`), Mouser/UniKeyIC=고정 키 | Mouser는 **토큰 갱신 불필요**(검색과 동일) |

## 2. Mouser Order API 흐름 (공식 + 오픈소스 SDK 기준)

주문은 단발 호출이 아니라 **Cart → Order 2단계 파이프라인**이다. 인증은 **검색과 동일한 `?apiKey=` 쿼리파라미터(확정)**, JSON 본문. 엔드포인트는 mouserhoo SDK 소스에서 확정(공식 Swagger가 빈약):

```
1) POST /api/v1/cart/items/insert    { CartItems:[{ MouserPartNumber, Quantity }] }     → CartKey 발급
2) GET  /api/v1/cart?cartKey=                                                             → 라인/합계/에러 확인
3) POST /api/v1/order/options/query  { OrderInitialize:{ CartKey, CurrencyCode:"USD" }}   → 배송지/결제/배송방법/통화 옵션
4) POST /api/v1/order                { Order:{ CartKey, CurrencyCode, SubmitOrder:false}} → 주문 미리보기(합계, 돈 안 나감)
5) POST /api/v1/order                { Order:{ CartKey, CurrencyCode, SubmitOrder:true }} → ★실제 주문 확정 → 주문번호 반환
6) GET  /api/v1/orderhistory/...                                                          → 이후 상태·배송 추적
   참고: GET /api/v1/order/countries?countryCode= · /currencies?shippingCountryCode=  (read-only, 키 검증용)
   참고: GET /api/v1/order/{orderNumber}  (주문 상세 조회)
```

- **결제/배송지는 계정 등록분이 기본.** `options/query`로 받은 배송방법(`PrimaryShipping.Code`)·결제수단(`Payment.Method`)을 `create order` 본문의 `Order`에 넣어 선택한다. 미지정 시 계정 기본값. (주소를 본문에 직접 줄 수도 있으나 필드 제약 많음 → SDK `validateOrderAddress` 참고)
- `create order` 검증 필수: `Order.CartKey`(≤36), `Order.CurrencyCode`(≤3). `SubmitOrder` 생략/false면 미리보기.
- 레이트리밋: 검색 기준 분당 30 / 일 1,000 (Order도 유사 가정).
- 검증 스크립트: `scratchpad/mouser-order-smoketest.mjs` (Cart→options→preview까지, 실주문 없음).

> ⚠️ **샌드박스가 없다. `SubmitOrder=true`는 실제 계정에 실제 결제·발주가 들어간다.** 첫 실주문이 곧 운영 주문이다. → 설계의 모든 안전장치는 이 사실에서 출발한다.

## 3. ★선결 과제 — 발주 데이터에 MouserPartNumber(SKU)가 없다

Order API의 **필수 입력은 `MouserPartNumber`**인데, 현재 발주 데이터까지 흐르지 않는다.

- 검색 시점엔 있음: `MouserPartsParserSubService:91` → `PcbPartsPriceSearch.sku`.
- 발주 박제 시점에 버려짐: `SelectedPriceCalculator.calculate`(:35-42)가 만드는 `SelectedPriceVO`에 **sku 필드 자체가 없음**:
  ```java
  record SelectedPriceVO(int unitPrice, int breakQuantity, String pkg, int moq, int stock, int qty) // sku 없음
  ```
- 이 VO가 곧 `POI.selected_price` JSON → **발주 항목엔 단가/수량/포장/MOQ/재고만 남고 MouserPartNumber는 소실**된다.

**해결안 (권장):** SKU를 검색→발주까지 흐르게 한다.
1. `SelectedPriceVO`에 `String sku` 추가.
2. `SelectedPriceCalculator`가 `bestRow.getSku()`를 VO에 채움(외부 공급사 선정 시).
3. `selected_price` JSON에 sku가 박제됨 → 주문 시 그대로 사용.
4. 프론트 비교탭의 외부 시세 동기화(`syncExternalSelectedPrices`)도 sku 보존 확인.

> 대안(비권장): 주문 시점에 `ManufacturerPartNumber`로 Mouser 재검색해 MouserPartNumber 역추적 — 느리고(레이트리밋) 다중 매칭 위험. sku 박제가 정석.

## 4. 데이터 모델 매핑

협력사가 Mouser(6253)인 POD를 "Mouser 주문 1건"으로 본다.

| 개념 | 우리 모델 | Mouser |
|------|----------|--------|
| 협력사별 발주서 | `sp_partner_order_document` (POD), UK(estimate_document_id, mb_no=6253) | 주문(Order) 1건 |
| 발주 항목 | `sp_partner_order_item` (POI), `selected_price` JSON | CartItem(MouserPartNumber+Quantity) |
| 주문 식별 | **신규 컬럼** | CartKey / WebOrderNumber / SalesOrderNumber |
| 통화 | 원본 USD 보존 + KRW 환산 박제 | CurrencyCode=USD |

**POD 신규 컬럼(제안):** `mouser_cart_key`, `mouser_web_order_number`, `mouser_sales_order_number`, `mouser_order_status`, `mouser_submitted_at`. (마이그레이션 수동 적용 — 본 프로젝트 관례, [project_pcb_as_reorder] 참고)

## 5. 백엔드 신규 구성물 (검색 구조 복제)

| 구성물 | 역할 |
|--------|------|
| `ApplicationProperties.Mouser.orderApiKey` | **Order 키는 검색 키와 별개(공식 확정)** → 신규 키 신청·추가 필수. 검색용 `apiKey` 재사용 불가 |
| `MouserOrderSubService` | Cart add/get, Order options/query, Order create(preview/submit), History — `MouserSubService`와 동일한 WebClient+`Mono<CCObjectResult<Map>>` 패턴 |
| `MouserOrderParser` | 응답 Map → 미리보기 DTO(합계·라인에러)·확정 DTO(주문번호) 변환 |
| Order 요청/응답 DTO | CartItems, OrderInitialize, OrderPreview, OrderConfirm POJO |
| `SpPartnerOrderService` 분기 | `_batch` 발주 시 mb_no=6253면 Mouser 경로 호출, 주문번호를 POD에 박제 |
| 리소스 엔드포인트 | 예) `POST /api/spPartnerOrders/mouser/preview`, `/mouser/submit` (또는 기존 `_batch`에 통합) |

## 6. 프론트 UX — 미리보기 → 실주문 2단계

`BomOrder.vue` → `PurchaseOrderConfirmModal`(bom-order.md §5) 흐름을 확장. 협력사가 Mouser면:

1. "발주" → **미리보기 호출**(`SubmitOrder=false`): Mouser가 계산한 라인별 단가·합계·배송비·에러를 모달에 표시. 라인 에러(단종/재고부족/MOQ 미달)면 **확정 버튼 비활성화**.
2. 사용자가 합계·배송지·결제 확인 후 **"실제 주문 확정"** 버튼(빨강, 1회용 확인) → `SubmitOrder=true`.
3. 성공 → 주문번호를 POD에 저장, 모달에 "Mouser 주문번호 SO###### 접수" 표시.
4. **발주 내역 노출:** 발주 상세/협력사 발주서 화면에 Mouser 주문번호·상태 컬럼 추가. 비-Mouser 협력사는 기존 수동 발주서 그대로(분기).

> 안전장치: 미리보기 없이는 확정 불가 / 확정 버튼은 명시적 2차 확인 / 실주문 성공 후 재클릭 멱등 처리(이미 주문번호 있으면 재제출 차단).

## 7. 견적 비교탭과의 관계

- Mouser 외부 시세는 이미 비교탭에 노출(§1). 발주 트랙(`orderMode=true`)에서 Mouser 선정 시 `order_selected_price`에 박제(bom-order.md §3.4).
- §3의 sku 박제가 적용되면 이 `order_selected_price`에도 MouserPartNumber가 포함되어 **재선정해도 주문 식별자 유지**.

## 8. 단계별 로드맵

- **Phase 0 — 외부 사전조건 확인(코드 외, §9):** Order API 키·결제수단·기본 배송지·계정 권한.
- **Phase 1 — SKU 박제(§3):** `SelectedPriceVO`+`SelectedPriceCalculator` 수정, 동기화 경로 검증. **돈 안 나감. 독립 배포 가능.**
- **Phase 2 — 미리보기까지(`SubmitOrder=false`):** `MouserOrderSubService`(Cart+options+preview)+파서+DTO, 프론트 미리보기 모달. **실제 Mouser 응답으로 검증, 여전히 돈 안 나감.**
- **Phase 3 — 실주문(`SubmitOrder=true`):** 확정 버튼·POD 주문번호 박제·멱등 처리. **소액 1건 파일럿 후 일반화.**
- **Phase 4 — 상태 추적:** Order History 동기화로 발주 상태/배송 갱신.

## 9. 미해결 / 외부 의존성 체크리스트 (Phase 0)

- [x] **Order API 키는 검색 키와 별개(공식 확정).** → My Mouser 계정 APIs 섹션에서 **Order 키 별도 신청** 필요(검색 `apiKey` 재사용 불가). 발급 여부만 확인.
- [ ] **결제수단**: 계정에 신용카드 또는 Net terms가 설정돼 있는가? 자동 주문이 어떤 결제로 나가는가?
- [ ] **기본 배송지/청구지**: `options/query`가 반환할 주소가 등록돼 있는가? 한국 배송 가능 통화/배송방법?
- [ ] **통화**: USD 고정인가? KRW 환산 박제는 §1 환율 인프라로 처리.
- [ ] **샌드박스 부재 대응**: 첫 실주문 파일럿 정책(소액·취소가능 품목) 합의.
- [ ] **레이트리밋**: 대량 발주 시 분당 30 한도 배치/지연 필요 여부.

## 10. 핵심 리스크

1. **실주문 = 실결제.** 샌드박스 없음 → 미리보기 단계 강제 + 명시적 확정 + 멱등(중복 제출 차단)이 필수.
2. **SKU 소실(§3)**을 먼저 막지 않으면 주문 자체가 불가.
3. **결제/배송지 계정 의존** → 코드만으로 완결 안 됨(Phase 0 선행).
4. 부분 실패(일부 라인 에러) 시 POD 상태 일관성 — 미리보기에서 차단해 예방.

## 11. ⛔ 구현 블로커 — 주문 API 권한 승인 대기 (Pending authorization) (2026-06-26 규명)

**근본 원인: 주문 키의 Order/Cart/Order History 접근이 모두 "Pending authorization"(Mouser 승인 대기) 상태.** My Mouser → Manage APIs 화면에서 세 API Type(Order/Cart/Order History) 모두 status=**Pending** 확인. 안내문: *"Your access to the API's listed below is pending authorization. You will receive an email as soon as it is authorized and the status will show as enabled."* → Mouser가 승인하면 이메일 통지 + status=**enabled** 로 바뀌며 해제된다.

승인 전 cart/order 호출은 HTTP 200으로 위장한 `text/html` "Access to this page has been denied" 페이지(약 18KB)로 거부된다(봇 차단 페이지처럼 보이나 실제는 **미승인 접근 거부**). 검색이 통과한 이유: 검색 키는 이미 승인/활성 상태. 아래 키×경로 2×2 매트릭스(승인 대기 중 측정)로 키·환경은 정상이고 권한 미승인 경로만 막힘을 확인했다:

| | 검색 경로(`/search`) | cart 경로(`/cart`) |
|--|--|--|
| **검색 키** | JSON ✓ (SearchResults) | HTML "Access denied" ✗ |
| **주문 키** | JSON ✓ (키 유효 인증됨, "Invalid identifier"는 형식오류일 뿐) | HTML ✗ |

- **주문 키는 유효**하고 호출 **환경(IP)도 통과**(주문 키로 검색 시 정상 JSON).
- **검색 키로 cart를 쳐도 동일 차단** → 키 무관, **경로별 봇 정책**.
- 브라우저 UA/Accept/Accept-Language/Referer 헤더 보강으로도 **안 풀림**(TLS 지문/JS 챌린지 기반 추정).
- Mouser 자사 `eu.mouser.com/api-order/` 안내 페이지조차 "Access denied"가 뜰 만큼 봇 차단이 광범위.

**→ 코드/키/환경 모두 정상. Mouser 승인만 대기하면 됨:**
1. 승인 완료 이메일 수신 + Manage APIs status가 Order/Cart 모두 **enabled** 로 바뀌는지 확인.
2. 승인이 과도하게 지연되면 Mouser API 지원에 "pending authorization 승인 진행" 문의(IP 화이트리스트가 아님).

이 블로커(승인) 해제 전까지 **Phase 2(미리보기)·3(실주문)은 진행 불가**. **Phase 1(SKU 박제)은 무관하게 진행 가능.** 승인되면 `_mouserCartTest` 로 즉시 재검증.

### ✅ 해결 + Phase 2 검증 완료 (2026-06-27)

2026-06-27 승인(enabled) → cart/order 정상 통과. 백엔드(`_mouserOrderPreviewTest`)로 **Cart → options/query → createOrder(SubmitOrder=false)** 전 구간 검증 완료. 미리보기가 에러 없이 성립(OrderLines/합계/배송/결제 모두 정상, `OrderTotal=6217`, `Order.Errors=[]`).

**확정 — createOrder 필수 입력 (계정=SamplePCB, 통화 KRW):**

| 필드 | 값/예시 | 비고 |
|------|---------|------|
| `Order.CartKey` | addCartItem 응답 CartKey | cart 생성으로 획득 |
| `Order.CurrencyCode` | `KRW` | 계정 통화 (USD 아님) |
| `Order.PrimaryShipping.Code` | `86` (FedEx Intl Priority - Bill Recipient) | options `Shipping.Methods[].Code` |
| `Order.PrimaryFreightAccount.Number` | `621326031` | **Bill Recipient 배송 시 필수**(자사 FedEx 청구) |
| `Order.Payment.Method` | `30` (신용카드) | options `Payment.PaymentTypes[].Method` |
| `Order.Payment.CreditCardLastFourDigits` | 예 `3253` | **Method=30 시 필수**(카드 식별) |
| `Order.SubmitOrder` | `false`(미리보기) / `true`(실주문) | |

- **호출 순서(순차)**: `addCartItem` → `options/query` → `createOrder`. (병렬 시 cart 컨텍스트 미바인딩)
- **함정**: ① 결제 Method=30은 카드 끝4자리 없으면 주문 전체 무효(OrderLines 0) ② Bill Recipient 배송은 FreightAccount 없으면 ShippingMethod 에러.
- 계정 설정(options/query 반환): BillingAddress/ShippingAddress = SamplePCB(SEOUL, KR), 배송 UPS/FedEx/DHL, FreightAccount FedEx `621326031`, 카드 Mastercard 3장(0956/8986/3253).

**진행 상황 (2026-06-27)**:
- ✅ 정식 코드 정리 (record DTO `MouserOrderRequest`·`MouserCartLine`, Java 21, 진단 코드 제거)
- ✅ Phase 1 (SKU 박제): `SelectedPriceVO.sku` + `SelectedPriceCalculator`/`applyMargin` 반영
- ✅ 발주 고정값 ("설정 고정"): `ApplicationProperties.Mouser` + yaml — KRW / 배송 86(FedEx Priority Bill Recipient) / 운송계정 621326031 / 결제 30(신용카드) / 카드 3253
- ✅ `MouserOrderSubService.placeOrder(lines, submitOrder)`: `addCartItems`(다중) → `options/query` → `createOrder`(고정값). 미리보기 PASS.

**남은 작업**:
1. **발주(POD) 통합** — `BomOrder` 발주 시 협력사가 Mouser(6253)면: 해당 POI들의 `selected_price.sku`/`qty` → `placeOrder` 미리보기 → 확정 → 실주문, 주문번호를 POD에 저장(컬럼 마이그). 미리보기 강제 + 멱등.
2. **Phase 3 실주문** — `SubmitOrder=true`, 첫 건은 실제 필요 소액 발주(샌드박스·취소 API 없음, 취소는 출고 전 고객센터 수동).

## 12. 다공급사 범용 설계 (Digikey/UniKeyIC/Arrow 확장 대비)

최종 목표는 Mouser 외 여러 외부 공급사 발주. **DB는 이미 범용, 서비스는 인터페이스로 추상화**(2026-06-27 결정).

**DB 범용성 (확인 완료)** — 새 공급사 추가 시 DB 변경 불필요:
| 자산 | 범용성 |
|------|--------|
| `POD.mb_no` | 공급사 식별자(6253 Mouser/6035 Digikey…) → 별도 provider 컬럼 불필요 |
| `external_order_no`/`external_order_status`/`external_synced_at` | 공급사 공통 |
| `external_cart_key` | Mouser Cart 특유(nullable → 타 공급사 무해; 토큰 다양해지면 `external_meta` JSON 일반화) |
| `selected_price.sku` | 공급사 무관 부품번호 |
| POD UK `(estimate_doc, mb_no, parent_mb_no)` | 공급사별 POD 분리 → external_* 독립 |

**서비스 추상화**: `ExternalSupplierOrderService`(`supplierMbNo`/`preview`/`submit`) + 공급사별 구현 + `mb_no` 라우팅(registry). 공통 라인 `ExternalOrderLine(sku, qty)`. `MouserOrderSubService` 가 첫 구현(6253). **새 공급사 = 구현 클래스 1개 + 설정**(DB·발주 흐름·POD 저장 재사용).

**진행 상황 (2026-06-27, 백엔드 발주 실행 통합 완료)**:
- ✅ registry: `SpPartnerOrderService` 생성자 `List<ExternalSupplierOrderService>` → `Map<mb_no, 구현>`
- ✅ 발주 실행: `executeExternalOrder(podId, submit)` — POD→POI sku 보충(`resolveSku`: ①POI→②PEI `selected_price.sku`)→`preview`/`submit`→실주문 성공 시 `external_*` 저장, 멱등
- ✅ 엔드포인트: `POST /{orderDocId}/external/preview|submit` (JwtAuth)
- ✅ POD 마이그(`external_*`) **운영 DB 적용 확인됨**(POD 조회 SQL 정상)
- ✅ **Phase 1 SKU 박제 실검증**: 동기화된 Mouser PEI 6/6 `selected_price.sku` 박제 확인(`_mouserPeiSkuTest`). 동기화는 견적 비교탭 조회(`getEstimateDocDetailForAllPartners`→`syncExternalSelectedPrices`) 시.

- ✅ **발주 실행 미리보기 실검증 완료(2026-06-27)**: 실제 Mouser POD(6라인)로 `_externalOrderPreviewTest` → POI엔 sku 없지만 `resolveSku` ②PEI 보충 성공, OrderLines 6/6, OrderTotal 4699 KRW, 배송(FedEx Bill Recipient)·결제(Mastercard)·Order.Errors 모두 정상.
- ✅ **OrderType 필수 발견·해결**: 재고 부족(backorder) 항목 있으면 `OrderType`(Unspecified/Rush/Complete) 필수.
- ✅ **부분배송 메커니즘 실험 확정(미리보기)**: backorder 항목 포함 카트로 OrderType 조합 실험 결과 —
  - `Complete` = **전량대기**(전량 입고 후 일괄, Secondary 무시)
  - `Rush` = **부분배송**(재고분 PrimaryShipping 즉시 + 백오더분 SecondaryShipping 나중) — 이름과 달리 실제는 부분배송 모드. `SecondaryShipping`+`SecondaryFreightAccount` 필수.
  - `Unspecified` = backorder 시 "select option" 에러
  - **채택: `OrderType=Rush` + Primary(86/621326031) + Secondary(86/621326031)** → 부분배송, 둘 다 자사 FedEx Bill Recipient라 배송비 0. (`MouserOrderRequest`에 `secondaryShippingCode`/`secondaryFreightAccount`, `ApplicationProperties.Mouser.orderType=Rush`+`orderSecondaryShippingCode`/`orderSecondaryFreightAccount`)
  - ✅ **실제 POD `placeOrder` 부분배송 실검증**: Primary 86 + Secondary 86 둘 다 적용, Ship/Payment/Order.Errors 모두 정상.

**프론트 통합 진행 (통합 흐름: 발주→POD생성→Mouser면 미리보기→확정)**:
- ✅ 백엔드 `SpPartnerOrderDetailDTO`에 `externalOrderNo`/`externalOrderStatus` 노출(`buildOrderDetailDTO`) — 재시작 필요
- ✅ 프론트 `services/purchaseOrderService.ts`: `externalOrderPreview`/`externalOrderSubmit`/`extractOrderNo`
- ✅ 프론트 `components/bom/MouserPreviewModal.vue`: 미리보기(OrderLines·합계·부분배송/백오더·실시간가격) → "실제 주문 확정"(멱등 confirm)
- ✅ `BomOrder.vue` 연결: `handleOrderConfirmSubmit`의 `_batch` 성공 후 Mouser(6253) 그룹이면 `byItId` 조회로 POD id 확보 → `MouserPreviewModal` 오픈 → `submitted`→주문번호 toast (`MB_NO_MOUSER=6253`, `openMouserPreview`/`handleMouserSubmitted`)
- ✅ `PurchaseOrderDetail.vue`: 카드 헤더에 `externalOrderNo`/`externalOrderStatus` 노출 (타입 `PartnerOrderDetail`에 필드 추가)
- ✅ **프론트 `vue-tsc -b` 타입체크 통과**

**프론트 통합 완료.** 남은 작업: ① 백엔드 재시작(DTO `external_*` 반영) ② 통합 테스트(프론트 dev → Mouser 발주 → 미리보기 → 소액 실주문 → `applyExternalOrderResult` 주문번호 필드 실검증) ③ 임시 검증 엔드포인트 제거(`_externalOrderPreviewTest`/`_mouserPeiSkuTest`/`_mouserOrderPreviewTest`/`_mouserPartialShipTest` + service `previewLatestExternalOrder`/`debugPeiSku`/`previewWithParams`). ② 실주문(`submit=true`) 응답의 주문번호 필드(`applyExternalOrderResult` — WebOrderNumber/SalesOrderNumber/OrderID) 실검증·보정(소액 파일럿) ③ ~~backorder 정책~~ → **부분배송(Rush) 채택 완료** ④ 임시 검증 엔드포인트 제거(`_externalOrderPreviewTest`/`_mouserPeiSkuTest`/`_mouserOrderPreviewTest`/`_mouserPartialShipTest`)(`_externalOrderPreviewTest`/`_mouserPeiSkuTest`/`_mouserOrderPreviewTest`).

검증 자산(임시, 해제 확인 후 제거): `PcbPartsResource._mouserMatrixTest` / `_mouserCartTest` / `_mouserSearchRawTest`, `MouserOrderSubService`(cart/order 클라이언트 + 헤더 보강 옵션).
