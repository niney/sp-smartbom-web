# DigiKey 발주 API 연동 — 설계 (2026-06-27)

> Mouser 발주([bom-order-mouser.md](./bom-order-mouser.md))로 깔아둔 다공급사 추상화 위에 DigiKey(mb_no=**6035**) 발주를 추가하는 설계 문서.
> 백엔드 `D:\work\workspace_other\samplepcb_xpse`, 프론트 `D:\work\workspace_other\sp-smartbom-web`.
> 상태: **조사 완료 / 설계 / 구현 전.** 샌드박스로 검증하며 단계 진행 예정.

## 1. 목표

BOM 발주에서 협력사가 DigiKey(6035)면 **검색 → 발주서(POD) → 미리보기 → 실주문**까지 자동화. Mouser와 동일한 통합 흐름을 재사용하되, DigiKey 고유의 인증·주문 API·결제 모델 차이를 흡수한다. 최종 목표는 Mouser·DigiKey·UniKeyIC·Arrow 공통 추상화.

## 2. Mouser와의 결정적 차이 (요약)

| 항목 | Mouser (구현됨) | DigiKey (설계) | 영향 |
|------|------|------|------|
| 인증 | `?apiKey=` 쿼리 (주문키 별개) | **3-legged OAuth만** (사용자 authorize→refresh token) | 🔴 토큰 매니저 신규 |
| 미리보기 | `SubmitOrder=false` (실 API 미리보기) | **dry-run 없음** — `POST /Orders`=즉시 실주문 | 🔴 preview 전략 재설계 |
| 결제 | 신용카드 Method=30 + 끝4자리 | **DigiKey Credit account**(외상), 카드 불필요 | 🟡 결제필드 제거 |
| 배송지 | 계정 등록분(options/query) | **요청 바디에 ShippingContact 명시** (+CustomerId) | 🟡 설정 고정값 |
| 카트 | Cart→Order 2단계(CartKey) | **카트 없음** — `POST /Orders` 단발 | 🟢 단순 |
| 부분배송 | `OrderType=Rush`(Primary/Secondary) | `ShipControl`("Immediate"/"Single") | 🟡 의미 매핑 |
| 통화 | KRW 지정 가능 | `Currency` 바디(예 "USD") — KRW 지원 여부 미확인 | 🟡 환산 가능성 |
| 테스트 | 샌드박스 없음(실결제) | **샌드박스 `sandbox-api.digikey.com`** | 🟢 안전 |
| 주문상태 | Order History 미구현 | **Order Status API 있음** | 🟢 추적 가능(선택) |

## 3. DigiKey Order API 사실 (조사 결과)

**엔드포인트** (Swagger `/Ordering/v3`):
- `POST /Ordering/v3/Orders` — 주문 제출 (유일 엔드포인트)
- Host: `api.digikey.com`(프로덕션) / `sandbox-api.digikey.com`(샌드박스)
- 헤더: `Authorization: Bearer {access_token}`, `X-DIGIKEY-Client-Id: {clientId}`
- **인증: Only 3-legged OAuth** (사용자 계정 귀속). 검색의 2-legged client_credentials로는 호출 불가.
- **전제: "active DigiKey Credit account" 필요** (회사 신용계정).

**요청 바디 `OrderRequest`** (required: `Currency`, `LineItems`, `PurchaseOrderNumber`, `ShippingContact`):
- `LineItems[]`: `DigiKeyPartNumber`(예 "P5555-ND"), `ManufacturerPartNumber`, `RequestedQuantity`, `UnitPrice`(expected, 검증용), `CustomerPartNumber`, `QuoteId`, `DeliveryDate`, `Schedules`, `LineItemNotes` …
- 배송: `ShipMethod`(문자열 enum: "FedEx ground"/"FedEx priority overnight"/"UPS ground"/"DHL worldwide Express" …), `ShipperAccountNumber`(선택), `ShippingContact`(필수: Name/Address/CustomerId/Telephone)
- 주문 제어: `PurchaseOrderNumber`(필수), `Currency`(필수, 예 "USD"), `ShipControl`("Immediate" 기본 / "Single"=부분배송 제어), `PackagingPreference`("DKR"/"CT"), `Taxable`, `OrderNotes`, `BuyerContact`
- **결제 필드 없음** → Credit account로 청구. **미리보기/validation-only 플래그 없음.**

**응답 `OrderResponse`**: `Message`, `SalesOrderId`(int; 0=Marketplace전용, -1=지연), `PurchaseOrderNumber`(에코), `SalesOrderIds_DKPlus`(배열, Marketplace).

**OAuth 3-legged** (`api.digikey.com/v1/oauth2`):
- authorize: `GET /authorize?response_type=code&client_id&redirect_uri(HTTPS)&state` → 브라우저 로그인 → code(수명 **1분**)
- token: `POST /token` grant_type=authorization_code (**code/client_id/client_secret/redirect_uri 를 본문 form 에** — Basic 헤더 아님, 실검증) → `access_token`(**30분**, expires_in≈1798) + `refresh_token`(**90일**, refresh_token_expires_in≈7775999 — 문서엔 "무기한"이라 했으나 실제 90일, 갱신마다 재발급) + token_type
- 갱신: `POST /token` grant_type=refresh_token → 새 access_token + **새 refresh_token**(최신본을 반드시 저장)

## 4. OAuth 3-legged 토큰 매니저 설계 (신규 핵심)

검색용 `DigikeySubService`는 이미 2-legged(client_credentials) Bearer + 토큰 파일 캐시를 구현하지만, **주문은 3-legged라 grant_type/refresh 흐름이 다르다 → 별도 토큰 매니저 신규**.

- **최초 1회 (사용자 작업)**: 브라우저로 authorize → code → token 교환으로 **refresh_token 확보**. (사용자만 가능, redirect_uri 필요)
- **영속 저장**: refresh_token을 **DB(권장) 또는 보안 설정**에 저장. access_token은 메모리/파일 캐시(30분).
- **갱신 로직**: access_token 만료 시 refresh_token으로 재발급하고 **응답의 새 refresh_token으로 즉시 갱신 저장**(이걸 놓치면 다음 갱신 실패 — 최대 함정).
- **refresh_token 90일 만료**(무기한 아님, 실측 7775999초): 갱신할 때마다 90일로 연장되지만 **90일간 한 번도 안 쓰면 만료**→헬퍼로 재인증. 주문 빈도가 낮으면 주기적 갱신(스케줄러) 고려.
- **저장 위치 결정 필요**: 운영 DB 테이블(예 `sp_oauth_token`) vs 파일. 멀티 인스턴스/재시작 고려 시 DB 권장.

## 5. 백엔드 재사용/수정/신규 (코드 조사 결과)

| 영역 | 요소 | 분류 | 비고 |
|------|------|------|------|
| 발주 추상화 인터페이스 | `ExternalSupplierOrderService`(supplierMbNo/preview/submit) | **재사용** | 변경 없음 |
| Registry/라우팅 | `SpPartnerOrderService` 생성자 `List→Map` | **재사용** | 새 @Service 추가 시 자동 등록 |
| 발주 실행 흐름 | `executeExternalOrder`(라우팅·멱등·타임아웃) | **재사용** | 공급사 무관 |
| sku 보충 | `resolveSku`(POI→PEI selected_price.sku) | **재사용** | 공급사 무관 |
| 발주 라인 POJO | `ExternalOrderLine(sku, quantity)` | **재사용** | 공통 |
| 검색 sku 채움 | `DigikeyPartsParserSubService.createPriceSearch` → `sku=DigiKeyProductNumber` | **재사용** | ✅ 이미 채움 |
| sku 박제 경로 | `SpEstimateService.syncExternalSelectedPrices`(6035 포함)+`SelectedPriceCalculator`+`SelectedPriceVO.sku` | **재사용** | ✅ 6035 이미 동기화 |
| preview/submit 엔드포인트 | `SpPartnerOrderResource` `/{id}/external/preview\|submit` | **재사용** | 공급사 무관 |
| 주문번호 추출 | `applyExternalOrderResult`(`Order`/WebOrderNumber/SalesOrderNumber/OrderID) | **수정** | DigiKey는 `SalesOrderId` — 공급사별 분기 |
| 설정 클래스 | `ApplicationProperties.Digikey`(baseUrl/clientId/clientSecret 존재) | **수정** | order* 발주 정책 필드 추가 |
| 설정 YAML | `application*.yaml` digikey 블록 | **수정** | order* + refresh_token 키 |
| DigiKey 주문 구현체 | `DigikeyOrderSubService` (미존재) | **신규** | implements, 6035, 3-legged Bearer, `POST /Orders`, preview/submit |
| DigiKey 주문 POJO | `DigikeyOrderRequest` (미존재) | **신규** | `MouserOrderRequest`(CartKey/카드)는 재사용 불가 |
| 3-legged 토큰 매니저 | (미존재) | **신규** | §4 |

> ★ DigiKey 검색 sku(`DigiKeyProductNumber`)가 이미 PEI `selected_price.sku`까지 흐름을 확인했고, 주문 LineItem이 `DigiKeyPartNumber`를 받으므로 **sku 파이프라인 그대로 연결 가능**. (검색이 돌려주는 ProductNumber와 주문이 받는 PartNumber가 동일 식별자인지 샌드박스에서 1건 확인 필요.)

## 6. 미리보기 + 카트(MyLists) 전략 (사용자 결정 2026-06-27)

DigiKey `POST /Orders`는 dry-run이 없지만, **MyLists API로 카트(리스트)에 담고 + 미리보기 후 주문**하는 흐름으로 간다.

1. **카트 담기 (MyLists)** — 발주 시 `CreateList` + `AddPartsToListId`로 DigiKey 리스트에 부품 담기. 디지키 사이트에서도 보이는 카트 = 사람이 최종 확인/추적 가능. (`orderUseMyLists` 플래그로 on/off)
2. **미리보기** — 박제된 `selected_price`(단가×수량)로 **자체 합계를 즉시** 표시(빠르고 확실, Mouser와 동일 UX). MyLists 응답에 가격이 있으면 디지키 실가격 병기, 정확가가 꼭 필요하면 Quote API(가격 락인) 보강 가능하나 **Quote는 수 분 소요**라 기본 흐름엔 미사용.
3. **실주문** — `POST /Orders`(LineItems 직접). **카트(MyLists)와 주문은 별개 호출**이라(MyLists→주문 자동변환 없음) LineItems를 그대로 전송.

> ★ MyLists·Ordering·Quote **모두 3-legged OAuth** → 토큰 하나로 카트+주문 공용(검색용 2-legged와는 별개 토큰). MyLists 담기는 부가(가시성/추적), 실제 주문은 LineItems로 별도 제출.

DigiKey 미리보기 대안으로 검토했으나 보류: (B) 샌드박스로 실 `POST /Orders` 미리보기 — 가격/재고 정확성 불확실, (C) Quote 단독 미리보기 — 수 분 소요. 모든 실주문 전 **샌드박스로 전 흐름 사전검증**(안전망).

**MyLists 엔드포인트**(3-legged): `POST CreateList`, `POST AddPartsToListId`, `GET GetPartsByListId`, `GET Lists`, `PUT UpdateListName`, `DELETE DeleteList`/`DeletePartFromListByUniqueId` 등. 가격 필드 포함 여부는 샌드박스 swagger로 확정.

## 7. 통화 전략

DigiKey `Currency`는 "USD" 예시 — 한국 발주가 USD일 가능성. 반면 `selected_price`는 파서가 **KRW로 정규화** 저장([필수 공급사 계약](../doc/README.md) 참조). 결정:
- 샌드박스에서 **`Currency:"KRW"` 허용 여부 확인**. 허용되면 KRW로 그대로 주문.
- USD만 가능하면 `UnitPrice`를 USD로 환산(`ExchangeRateService`, [USD 다중통화 박제](./bom-order-mouser.md) 인접) 또는 `UnitPrice` 생략(DigiKey 자체 가격 적용, expected price는 검증용이라 생략 가능 추정). → 샌드박스 1건으로 확정.

## 8. 프론트 일반화 (Mouser→External, 코드 조사 결과)

현재 Mouser 전용 하드코딩을 공급사 무관으로 일반화:
- `BomOrder.vue`: `MB_NO_MOUSER=6253` → `EXTERNAL_SUPPLIER_MB_NOS = new Set([6253, 6035])`; `mouserModalOpen/PodId/PartnerName` → `external*`; 발주 후 분기 `g.mbNo===6253` → `.has(g.mbNo)`; `openMouserPreview()` → `openExternalPreview(mbNo)` 파라미터화.
- **★ 멀티 외부공급사 처리**: 한 itId에 Mouser+DigiKey POD가 동시에 있을 수 있음(현재는 6253 하나만 검색). → 발주 후 외부공급사 POD들을 **큐로 순차 미리보기**(모달 닫으면 다음 공급사).
- `MouserPreviewModal.vue` → `ExternalPreviewModal.vue`: 문구 `partnerName` 주입, `MouserPartNumber/MouserATS` 필드 → 공급사 무관 필드명(백엔드 preview 응답 정규화와 협의).
- `PurchaseOrderDetail.vue`: "Mouser 주문" 레이블 → `{{ partnerName }} 주문`.
- `purchaseOrderService.ts`: `MouserOrder` 타입 → `ExternalOrder`로 리네이밍/리매핑.
- **preview 응답 정규화**: 모달이 공급사 무관하려면 백엔드 `preview()`가 `{ lines:[{partNumber, description, quantity, unitPrice, available}], total, currency, shipments }` 같은 **공통 형태**로 반환하는 게 이상적(Mouser/DigiKey 모두 이 형태로 매핑). 현재는 공급사 원본 Map 패스스루 → 정규화 레이어 추가 권장.

## 9. 단계별 구현 계획

0. **Phase 0 (검증·사용자)**: DigiKey 개발자 앱 등록(샌드박스+프로덕션, redirect_uri), Credit account 확인, Order 권한 확인, 6035 회원 확인. 샌드박스에서 OAuth 3-legged 수기 토큰 획득(Postman) + `POST /Orders` 1건 → 응답 구조/통화(KRW)/식별자(ProductNumber=PartNumber) 확정.
1. **OAuth 토큰 매니저** (백엔드): 3-legged refresh token 저장/갱신. 샌드박스 토큰으로 검증.
2. **`DigikeyOrderSubService`** (백엔드): implements, 6035, `POST /Orders`(샌드박스 baseUrl), preview(=§6 A)/submit. `DigikeyOrderRequest` POJO. `ApplicationProperties.Digikey` order* + YAML.
3. **`applyExternalOrderResult` 일반화** (백엔드): 공급사별 주문번호 추출(DigiKey=`SalesOrderId`).
4. **프론트 일반화** (§8): mb_no Set, 멀티 공급사 큐, 모달/타입 일반화, preview 정규화.
5. **샌드박스 통합 검증**: 프론트→발주→미리보기→(샌드박스)실주문 전 흐름. 응답·주문번호 박제 확인.
6. **프로덕션 전환**: baseUrl 토글 + 소액 1건 실주문.

## 10. 샌드박스에서 확정할 미해결 항목

- [ ] `Currency:"KRW"` 허용 여부 (안 되면 USD 환산/생략)
- [ ] 검색 `DigiKeyProductNumber` == 주문 `DigiKeyPartNumber` 동일 식별자 여부
- [ ] `OrderResponse` 실제 필드(주문번호=`SalesOrderId`)와 멱등 키
- [ ] `ShipControl`/`ShipMethod` 부분배송·배송비(자사 계정 Bill Recipient 대응) 정책
- [ ] `ShippingContact.CustomerId`(DigiKey 고객번호) 값 + 고정 배송지
- [ ] `UnitPrice` 생략 가능 여부(없으면 통화 환산 필수)
- [ ] Order 권한이 별도 승인 대상인지 (Mouser 전례)

## 11. 사용자 준비물 (Phase 0)

1. DigiKey 개발자 앱(샌드박스 + 프로덕션), `client_id`/`client_secret`, `redirect_uri`(HTTPS)
2. DigiKey **Credit account** (외상 결제 — 카드 아님)
3. 최초 3-legged 사용자 인증으로 **refresh_token** 1회 확보 (브라우저 로그인 — 사용자만 가능)
4. 고정 배송지(ShippingContact) + DigiKey `CustomerId`
5. 6035 회원이 `g5_member`에 존재 (확인됨)

## 12. 파일 맵 (예정)

**백엔드 (신규/수정)**
- `service/common/sub/DigikeyOrderSubService.java` — 신규 (implements, 6035, POST /Orders, preview/submit)
- `service/common/sub/DigikeyOAuthTokenManager.java`(가칭) — 신규 (3-legged refresh)
- `pojo/DigikeyOrderRequest.java` — 신규
- `service/SpPartnerOrderService.java` — `applyExternalOrderResult` 공급사별 분기 (수정)
- `config/ApplicationProperties.java` `Digikey` — order* 필드 추가 (수정)
- `resources/application*.yaml` digikey 블록 — order*/token (수정)
- (재사용) `ExternalSupplierOrderService`, `ExternalOrderLine`, `executeExternalOrder`, `resolveSku`, `SpPartnerOrderResource`, `DigikeyPartsParserSubService`

**프론트 (일반화)**
- `components/bom/ExternalPreviewModal.vue` — `MouserPreviewModal` 일반화 (rename)
- `views/BomOrder.vue` — mb_no Set + 멀티 공급사 큐 + external* 리네이밍
- `views/PurchaseOrderDetail.vue` — partnerName 레이블
- `services/purchaseOrderService.ts` — `ExternalOrder` 타입

## 참고
- 정본 Mouser: [bom-order-mouser.md](./bom-order-mouser.md), 인수인계: [bom-order-mouser-handoff.md](./bom-order-mouser-handoff.md)
- DigiKey 개발자 포털: developer.digikey.com (Ordering v3, OAuth 3-legged, 샌드박스)
