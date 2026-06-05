# BOM 발주 — 백엔드 전수 분석

주문 리스트 + 발주서 생성/조회의 모든 백엔드 코드 전수. **발주는 견적과 별개 테이블(`sp_partner_order_*`)** 로 동작한다.
프론트는 [bom-order.md](./bom-order.md), 데이터 매핑은 [bom-order-data.md](./bom-order-data.md).

## 1. BOM 발주가 호출하는 엔드포인트

| 화면/동작 | 메서드 · 경로 | Resource | Service |
|-----------|---------------|----------|---------|
| 주문 내역 리스트 | `GET /api/g5ShopOrders/_search` | G5ShopOrderResource:34 | `G5ShopOrderService.search` |
| 발주서 생성 | `POST /api/spPartnerOrders/_batch` | SpPartnerOrderResource:79 | `SpPartnerOrderService.createPartnerOrderBatch` |
| 발주 상세 조회 | `GET /api/spEstimates/byItId/{itId}` | SpEstimateResource:61 | `getDetailByItId` (BOM검토와 공유, order 트랙 필드 포함) |
| 발주 선정 저장 | `POST /api/spEstimates/items/_batch/selectPartner` | SpEstimateResource:119 | `selectPartnerEstimateItems`(order 분기) |
| 발주 시 견적 저장 | `POST /api/spEstimates` | :44 | `create` |
| 첨부 업로드 | `POST {FILE_SERVER}/api/uploadFileByAnonymous` | (파일서버, serviceType=`bom`) | — |

**참고(발주 조회 전용, BomOrder가 직접 호출 안 함)**: `SpPartnerOrderResource`의 `/_search`(SpOrderService), `/_searchWithPartnerOrders`, `/{orderDocId}`, `/byItId/{itId}`(발주서 상세 — 협력사/발주내역 화면용). g5ShopOrders의 `/{odId}`, `/byItId/{itId}`(주문 상세).

## 2. 주문 내역 리스트 — g5ShopOrders/_search

### 2.1 컨트롤러/서비스
`G5ShopOrderResource.search`(:34) → `G5ShopOrderService.search`(:32-40): `findOrderList` + `countOrderList` → `G5ShopOrderListDTO.from` → `PagingAdapter`.

### 2.2 쿼리 — G5ShopOrderRepositoryImpl.findOrderList (:26-54)
- FROM `g5_shop_order` LEFT JOIN member. **2단계**: 먼저 `odId` 페이징 조회(ORDER BY `od_time` DESC) → 그 id들로 member·carts fetchJoin.
- `buildSearchCondition`(:98-146):
  - `odStatus` eq, `mbId` eq, `caId`(카테고리: cart→shopItem.caId in 서브쿼리).
  - `q`(검색어): field 없으면 `odName/mbId/odEmail/member.mbName/member.mbNick` 부분일치(OR), field 지정 시 해당 컬럼만.
- **itId는 `carts.get(0).itId`**(주문의 첫 장바구니, `G5ShopOrderListDTO.from:86-89`). 주문에 여러 cart면 첫째만.

### 2.3 응답 — G5ShopOrderListDTO ← g5_shop_order(+member, +cart)
odId, mbId, odName/odEmail/odTel/odHp, odStatus, odSettleCase, odCartPrice, odReceiptPrice, odCancelPrice, odRefundPrice, odSendCost, odDeliveryCompany, odInvoice, odInvoiceTime, odTime, **itId(cart[0])**, member*(memberNo/Name/Nick/Email/Tel/Hp).
- 프론트 `ShopOrderList.vue`는 `page = currentPage-1`(0-base) 전송, `q`/`odStatus` 필터.

## 3. 발주서 생성 — spPartnerOrders/_batch (핵심)

### 3.1 컨트롤러 (SpPartnerOrderResource:79-82)
`POST /_batch` body `SpPartnerOrderBatchCreateDTO{items[], payments[], files[]}` → `createPartnerOrderBatch`.

### 3.2 서비스 — createPartnerOrderBatch (SpPartnerOrderService:124-205)
한 트랜잭션, `DEFAULT_STATUS = "발주접수"`:
1. **EstimateItem 일괄 조회**(:136-142): `findAllByIdWithDocument`(estimate_document JOIN FETCH) → Map.
2. **항목 루프**(:147-189): 각 item마다
   - `docKey = estimateDocument.id + "_" + mbNo`로 **POD upsert 캐싱**(`docCache.computeIfAbsent`): `findByEstimateDocumentIdAndMbNo` 없으면 새 POD(status=발주접수) 생성.
   - **POI upsert**(`findByEstimateItemIdAndPartnerOrderDocumentId` 없으면 신규): `selectedPrice`(요청 JSON)·status(빈값이면 발주접수)·memo·dateCode·deliveryDate 설정.
   - `saveAll`(:191).
3. **결제정보 적용**(`applyPaymentInfo`:207-232): payments의 (estimateDocumentId, mbNo)로 POD 찾아 `payment_terms`/`remitted_at` 갱신.
4. **첨부파일**(`saveAttachedFiles`:234-271): (estimateDocumentId, mbNo)로 POD 찾아 `partner_order_document` ref 파일 **전부 삭제 후 재삽입**(교체).
5. **orderPrice 계산**(`calculateAndSetOrderPrice`:273-285): POD별 POI들의 `selected_price` JSON에서 `unitPrice × qty` 합산 → `POD.order_price`. selectedPrice 비거나 unitPrice/qty 없으면 `BusinessException`(:287-303).

→ **발주서(POD) = (견적서 × 협력사) 단위, 발주항목(POI) = 견적항목별**. 견적의 PED/PEI와는 별도 테이블·생명주기.

## 4. 발주 선정 (order 트랙) — selectPartnerEstimateItems
(SpEstimateService:1004-1093, BOM 검토 문서에서 상세) — 발주 단계 비교탭(`orderMode=true`)이 호출:
- `orderPartnerEstimateItemId`가 지정되면: `estimate_item.order_partner_estimate_item` FK 설정 + **`order_selected_price`에 선택 시점 협력사가(PEI.selected_price) 박제**(:1054-1063).
- 둘 다 null이면 견적 선정 해제(레거시). → 발주 트랙은 `order_*` 컬럼만 건드리고 견적 `selected_*`/`confirmed_price` 불변.

## 5. 발주 시 견적 저장 — create
- `BomOrder.handleSave`는 발주 트랙 항목에 `orderSelectedPrice`(+`orderSelectedPartnerEstimateItemId`)를 추가 전송.
- 백엔드 `SpEstimateCreateDTO.EstimateItemDTO`는 `orderSelectedPrice`만 받는다(`updateEstimateItemEntity`에서 null이면 IGNORE로 보존). **`orderSelectedPartnerEstimateItemId` 키는 DTO에 없어 무시됨** — 발주 선정 FK 저장은 오직 `selectPartner`(order 경로)로만 이뤄진다. (§9 주의)
- 조회(`getDetailByItId`)는 ordered면 `fillConfirmedPriceIfNeeded`로 `order_confirmed_price`(= order_selected_price 동결)도 백필.

## 6. 발주 상세 조회 (참고) — getOrderDetail / byItId
- `SpPartnerOrderService.getOrderDetail(orderDocId)`(:71-78) / `getOrderDetailByItId(itId, partnerMbNo)`(:85-93): 협력사면 `findByEstimateDocumentItIdAndMbNo`로 격리, 관리자면 전체.
- `buildOrderDetailDTO`(:95-118): POD 문서정보 + `findDetailItemsForOrder(estimateDocId, orderDocId)`.
- `findDetailItemsForOrder`(SpEstimateDocumentRepositoryImpl:514-533): `sp_estimate_item LEFT JOIN pcb_parts LEFT JOIN sp_partner_order_item(orderDocId)` → `SpPartnerOrderDetailDTO.ItemDTO`. **LEFT JOIN**이라 미발주 항목도 포함(orderItemId null).
- ※ BomOrder 화면은 이 발주 상세 API가 아니라 `spEstimates/byItId`(견적+order 필드)를 쓴다. 위 API는 발주내역/협력사 화면용.

## 7. 엔티티 (발주 테이블)
- **sp_partner_order_document (POD)**: id, estimate_document_id(FK), mb_no, status, **order_price**, memo, delivery_date, **payment_terms**, **remitted_at**, write/modify. **UK(estimate_document_id, mb_no)**. member(mb_no→g5_member). partnerOrderItems(1:N cascade ALL).
- **sp_partner_order_item (POI)**: id, estimate_item_id(FK), partner_order_document_id(FK), mb_no, selected_price(JSON), status, memo, date_code, delivery_date, **shipment_id**, **ship_qty**, write/modify. **UK(estimate_item_id, partner_order_document_id)**. → `shipment_id`/`ship_qty`로 **물류/선적 단계 연결**.
- 공유: sp_estimate_document/item, g5_shop_order/cart, g5_member, pcb_parts, sp_file(ref_type=`partner_order_document`).

## 8. 발주서 삭제 경로 (연계)
- 견적서 삭제(`SpEstimateService.delete`)가 POD를 cascade: `spShipmentService.deleteByPartnerOrderDocumentId`(선적 정리) → 발주서 첨부 삭제 → POD `deleteAll`(POI cascade). (BOM 검토 backend §2.6)

## 9. 미해결 / 주의
- **`orderSelectedPartnerEstimateItemId` 키 미스매치**: 프론트 `BomOrder.handleSave`가 보내지만 백엔드 create DTO에 없음 → 무시. 발주 선정 FK는 `selectPartner`(orderPartnerEstimateItemId)로만 저장. 의도된 미러링 잔재인지 확인 필요.
- `SpOrderService`(spPartnerOrders/_search, `findOrderList` on shopCart)와 `G5ShopOrderService`(g5ShopOrders/_search, `findOrderList` on shopOrder)가 둘 다 존재 — BOM 발주 리스트는 **후자(g5ShopOrders)** 사용.
- `G5ShopOrderSearchParam`(odStatus/mbId/caId/q/field) 부모 SearchParam 미정독.
- 발주 status 값 집합(`발주접수`~)·전이 주체는 물류/선적 단계에서 더 드러남.
