# 외부 공급사 발주 (Mouser 등)

## Purpose

유명 외부 공급사(Mouser·향후 Digikey/UniKeyIC/Arrow)에 **시스템이 직접 주문을 자동 제출**하는 모듈. 기존 발주([발주 관리](purchase-orders.md))가 협력사에 발주서(메일/문서)를 만들어 전달하는 수동 흐름인 데 비해, 여기서는 **Mouser Order API로 카트를 만들고 미리보기→실주문까지 자동화**한다.

핵심 흐름(통합): **BOM 발주 확정 → 발주서(POD) 생성 → 협력사가 Mouser(mb_no=6253)면 미리보기 모달 → "실제 주문 확정" → Mouser 실주문 + 주문번호 박제.** Mouser는 첫 구현체이고, **다공급사로 확장 가능한 추상화 토대**(`ExternalSupplierOrderService` + `mb_no` 라우팅)를 함께 깔았다.

상태(2026-06-27): **미리보기·부분배송까지 실데이터 검증 완료**, 실주문(`submit=true`)만 테스트 미완.

## Architecture

**프론트 (sp-smartbom-web):**
- `src/services/purchaseOrderService.ts` — `externalOrderPreview`/`externalOrderSubmit`/`extractOrderNo`
- `src/components/bom/MouserPreviewModal.vue` — 미리보기(OrderLines·합계·부분배송/백오더·실시간가격) → 실제 주문 확정(멱등 confirm)
- `src/views/BomOrder.vue` — 발주 확정(`handleOrderConfirmSubmit`)의 `_batch` 성공 후 Mouser 그룹이면 `byItId` 조회로 POD id 확보 → 미리보기 모달(`openMouserPreview`/`handleMouserSubmitted`, `MB_NO_MOUSER=6253`)
- `src/views/PurchaseOrderDetail.vue` — 발주상세 카드 헤더에 외부 주문번호/상태 노출

**백엔드 (samplepcb_xpse, 별도 레포):**
- `service/common/sub/ExternalSupplierOrderService.java` — 다공급사 인터페이스(`supplierMbNo`/`preview`/`submit`)
- `service/common/sub/MouserOrderSubService.java` — Mouser Cart/Order 클라이언트(WebClient), `placeOrder`(addCartItems→options/query→createOrder)
- `service/SpPartnerOrderService.java` — `executeExternalOrder`(POD→POI sku 보충→preview/submit), registry(`Map<mb_no, 구현>`)
- `pojo/ExternalOrderLine.java`·`MouserOrderRequest.java`(record), `domain/entity/SpPartnerOrderDocument.java`(external_* 컬럼)

## Talks To

- **Mouser API** (`api.mouser.com`, 인증 `?apiKey=` 쿼리, 주문 키는 검색 키와 별개):
  - `POST /api/v1/cart/items/insert` → CartKey
  - `POST /api/v1/order/options/query` → 계정 배송/결제 옵션
  - `POST /api/v1/order` (`SubmitOrder` false=미리보기 / true=실주문)
- **백엔드 발주 API** (프론트→검색서버): `POST /api/spPartnerOrders/{podId}/external/preview|submit`, `GET /api/spPartnerOrders/byItId/{itId}`(POD id 확보)
- **견적 동기화**: PEI `selected_price.sku`는 견적 비교탭 조회(`syncExternalSelectedPrices`) 시 박제 → 발주 시 sku 보충에 사용. → [세트수량 박제](../concepts/set-quantity-stamping.md) 인접

## API Surface

- `POST /api/spPartnerOrders/{orderDocId}/external/preview` — POD 항목 → Mouser 미리보기(실주문 없음)
- `POST /api/spPartnerOrders/{orderDocId}/external/submit` — 실주문, 성공 시 `external_*` 저장, **멱등**(이미 주문번호 있으면 차단)
- 프론트 service: `externalOrderPreview(podId)` / `externalOrderSubmit(podId)` (both POST, `authFetch` JWT)
- 호출 순서(순차 필수): `addCartItems → options/query → createOrder`

## Data

- **POD 신규 컬럼** (`sp_partner_order_document`, 마이그 `alter_sp_partner_order_document_mouser.sql`): `external_order_no`, `external_cart_key`, `external_order_status`, `external_synced_at`
- **`selected_price.sku`** (`SelectedPriceVO.sku`) — 외부 공급사 부품번호(Mouser MouserPartNumber). 검색 결과→PEI 박제, 발주 시 POI→PEI 순으로 보충
- **발주 고정값** (`ApplicationProperties.Mouser`, application-dev.yaml): 통화 KRW, 배송 86(FedEx Priority Bill Recipient)+운송계정, 결제 30(신용카드)+카드끝4자리, OrderType=Rush(부분배송), Secondary 배송/운송계정
- 공급사 식별 = `POD.mb_no`(6253=Mouser) → 별도 provider 컬럼 불필요, 공급사별 POD 분리(UK)

## Key Decisions

- **2026-06-27: 다공급사 범용 설계** — DB는 `mb_no` 공급사 식별 + `external_*`로 이미 범용, 서비스만 `ExternalSupplierOrderService` 인터페이스 + 구현 라우팅. 새 공급사 = 구현 클래스 1개 + 설정. → [외부 공급사 발주 추상화](../concepts/external-supplier-ordering.md)
- **2026-06-27: 부분배송 = `OrderType=Rush`** — 미리보기 실험으로 확정. Rush가 (이름과 달리) 재고분 Primary 즉시 + 백오더분 Secondary 나중 배송. Complete=전량대기. 둘 다 자사 FedEx Bill Recipient라 배송비 0. 백오더분은 재주문 불필요(자동 후속 배송).
- **2026-06-27: SKU 박제** — 프론트가 sku 미전송 → 백엔드 `resolveSku`가 ①POI→②PEI `selected_price.sku` 보충. `SelectedPriceVO`에 `sku` 추가가 선결 과제였음. → [세트수량 박제](../concepts/set-quantity-stamping.md)
- **통합 흐름 채택** — 발주서 생성/주문 분리 대신 "발주→미리보기→확정" 한 흐름(POD 생성 후 미리보기). 결제/파일 모달은 Mouser엔 미리보기 모달로 대체.
- **설정 고정 정책** — 배송/카드/운송계정/통화를 application.yaml에 고정(발주 화면 선택 대신).

## Gotchas

- **샌드박스 없음** → `submit=true`는 실주문(실결제). 취소 API 없음(출고 전 Mouser 고객센터 수동). 미리보기 강제 + 명시 확인 + 멱등으로 방어.
- **Mouser 봇차단(DataDome/Akamai)** → 로컬 Node `fetch` 불가, 백엔드 WebClient만 통과. cart/order는 키 **승인(enabled)** 필요(My Mouser APIs, 검색 키와 별개).
- **카드 끝4자리 누락** 시 주문 전체 무효(OrderLines 0). **Bill Recipient 배송**은 FreightAccount 필수.
- **재고부족(backorder) 항목** 있으면 `OrderType` 필수(`Unspecified`=에러, `Rush`=부분배송, `Complete`=전량대기).
- **호출 병렬 금지** — `options/query`가 카트 컨텍스트를 바인딩하므로 `createOrder` 전 순차 호출 필수(병렬 시 OrderLines 0).
- **실주문 응답 주문번호 필드 미확정** — `applyExternalOrderResult`가 `WebOrderNumber/SalesOrderNumber/OrderID` 순으로 추출, 첫 실주문으로 실응답 확정 필요.
- **임시 검증 엔드포인트 잔존** — `_externalOrderPreviewTest`/`_mouserPeiSkuTest`/`_mouserOrderPreviewTest`/`_mouserPartialShipTest`(JWT-free) — 실주문 검증 후 제거 예정.

## Sources

- `doc/bom-order-mouser.md`
- `doc/bom-order-mouser-handoff.md`
- `src/services/purchaseOrderService.ts`
- `src/components/bom/MouserPreviewModal.vue`
- `src/views/BomOrder.vue`
- `src/views/PurchaseOrderDetail.vue`
