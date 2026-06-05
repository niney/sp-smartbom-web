# BOM 검토 상세 페이지 — 백엔드 전수 분석

백엔드: `D:\work\workspace_other\samplepcb_xpse` (Spring Boot, JPA + QueryDSL + Elasticsearch). 패키지 `kr.co.samplepcb.xpse`.
프론트 매핑은 [bom-review-detail-frontend.md](./bom-review-detail-frontend.md), 시나리오는 [bom-review-detail-flows.md](./bom-review-detail-flows.md), 컬럼/필드 레퍼런스는 [bom-review-detail-data.md](./bom-review-detail-data.md).

응답 래퍼는 coolib `CCResult`(result/message) / `CCObjectResult<T>`(+data) / `CCPagingResult<T>`(+totalCount/currentPage/size/offset). 모든 엔드포인트 `@JwtAuth`(Bearer).

## 1. 상세 페이지가 호출하는 엔드포인트 전체

| # | 메서드 · 경로 | Resource | Service 메서드 | 프론트 호출처 |
|---|---------------|----------|----------------|---------------|
| 1 | `GET /api/spEstimates/byItId/{itId}` | SpEstimateResource:61 | `getDetailByItId` | `fetchItem` |
| 2 | `GET /api/spEstimates/{id}` | :54 | `getDetail` | 비교탭 base |
| 3 | `GET /api/spEstimates/_search` | :68 | `search` | `fetchPaymentInfo`/목록 |
| 4 | `POST /api/spEstimates` | :44 | `create` | `handleSave` |
| 5 | `POST /api/spEstimates/{id}/status` | :82 | `updateStatus` | `handleStatusChange` |
| 6 | `GET /api/spEstimates/{estimateItemId}/partnerEstimateItems` | :90 | `searchPartnerEstimateItems` | PartRfqModal |
| 7 | `POST /api/spEstimates/items/_batch/selectPartner` | :119 | `selectPartnerEstimateItems` | 협력사 선정/해제·비교탭 |
| 8 | `DELETE /api/spItems/{itId}` | SpItemResource:55 | `SpItemService.delete` | 견적서 삭제 |
| 9 | `POST /api/spPartnerEstimates/_batch` | SpPartnerEstimateResource:117 | `createPartnerOrderBatch` | 협력사 견적요청 |
| 10 | `POST /api/spPartnerEstimates/_batch/delete` | :124 | `deletePartnerOrderBatch` | 협력사 견적 삭제 |
| 11 | `GET /api/spPartnerEstimates/estimateDocuments/{id}` | :72 | `getEstimateDocDetailForAllPartners` | 비교탭 협력사 |
| 12 | `GET /api/pcbParts/_searchMultiSource` | PcbPartsResource:152 | `pcbPartsService.searchMultiSource` | PartSearchModal |
| 13 | `POST /api/pcbParts/_savePart` | :58 | `savePart` | PartManualAddModal |
| 14 | `GET /api/pcbParts/_searchExactMatch` | :94 | `searchExactMatch` | PartManualAddModal 폴백 |
| — | `GET {samplepcb}/api/partner`, `/api/login` | (그누보드 PHP, 별도 시스템) | — | 협력사 목록·인증 |

## 2. SpEstimateService (핵심 비즈니스 로직)

위치: `service/SpEstimateService.java`. 의존 리포지토리 다수 + `PcbPartsMultiSearchService`, `SpShipmentService`, `SpEstimateMapper`.

상수(:77-94):
- `DEFAULT_STATUS = "협력사 견적접수"`.
- 필수 협력사 `REQUIRED_PARTNER_MB_NOS = [6035(Digikey), 6036(UniKeyIC), 6045(SamplePCB)]`.
- `EXTERNAL_SYNC_TTL_MILLIS = 24h`, `EXTERNAL_SYNC_TIMEOUT = 15s`.
- `SELECTED_PRICE_CALCULATOR = SelectedPriceCalculator` (수량별 단가 계산).

### 2.1 create (견적서 생성/upsert) — :141-245
한 트랜잭션에서 itId 기준 4테이블 upsert:
1. **상품**(:145-161): `toItemCreateDTO()`로 위임. itId 없으면 `System.currentTimeMillis()`. 존재하면 `applyTo`(update), 없으면 `toG5ShopItem`(insert).
2. **장바구니**(:163-172): `findByItId` upsert(1:1).
3. **견적서**(:174-187): `findByItId` upsert. 신규면 writeDate, 항상 modifyDate. `spEstimateMapper.updateDocument`로 문서 필드 매핑.
4. **견적 항목**(:189-221): 기존 `id` Map과 대조 — `id` 일치하면 `updateEstimateItemEntity`(선정 정보 보존), 없으면 신규 `toEstimateItemEntity`. **요청에 없는 기존 항목은 `removeIf`로 삭제**(orphanRemoval). 
5. **첨부파일**(:225-239): `estimate_document` ref 전부 삭제 후 재삽입.
6. **필수 협력사 보장**(:242): `ensureRequiredPartners`.
- 반환: `toDetailDTO(savedDoc, savedFiles)`.

### 2.2 ensureRequiredPartners / upsertPartnerDoc — :252-298
- 필수 3사 각각 PED(sp_partner_estimate_document) upsert(`findByEstimateDocumentIdAndMbNo`, 없으면 생성, status=DEFAULT_STATUS).
- 각 estimate_item × mbNo 조합 PEI가 없으면 생성(기존은 건드리지 않음). 신규 PEI는 `saveAll` 일괄.
- **저장(create)뿐 아니라 `getEstimateDocDetailForAllPartners`(비교탭 조회)에서도 호출**(:812) → 비교탭 진입만으로 필수 협력사 행이 생성됨.

### 2.3 syncExternalSelectedPrices (외부 시세 동기화) — :307-396
- 대상: 필수 3사 PED의 PEI 중 `external_synced_at`이 24h 지난 것(`findByPartnerEstimateDocumentIdInWithPart`).
- partName 수집 → `pcbPartsMultiSearchService.searchExternalBatch(...)`(`POST /api/pcbParts/_searchExternalBatch`, 15s 타임아웃, reactive `.block`).
- mbNo별 인덱스: Digikey=external.digikey, UniKeyIC=external.unikeyic, SamplePCB=`pcbPartsSearchRepository.findByServiceTypeAndPartNameKeywordIn(SAMPLEPCB,...)`.
- 각 PEI: `SELECTED_PRICE_CALCULATOR.calculate(matched, qty)` → 기존값과 동일하면 UPDATE 스킵(synced 시각만 갱신), 다르면 `selected_price`/`date_code`/`modify_date` 갱신.
- 실패는 `getEstimateDocDetailForAllPartners`에서 try/catch로 흡수(:818-822) — 응답을 막지 않음.

### 2.4 getDetail / getDetailByItId (상세 조회) — :436-467
- `findDetailById` / `findDetailByItId`(repository, fetch join).
- `ordered = isOrdered(doc)`(:469-471): 장바구니에 주문(shopOrder) 존재 여부.
- ordered면 `fillConfirmedPriceIfNeeded`(:478-504): `confirmed_price` 비면 (selectedPartner.selectedPrice > item.selectedPrice) 복사, `order_confirmed_price` 비면 `order_selected_price` 복사 → 변경 시 saveAll.
- `toDetailDTO(doc, files)` + `dto.setOrdered`.

### 2.5 search / searchWithPartners 등 — :510-534
- `search`: `findEstimateList` + `countEstimateList`(목록·결제정보용).
- `searchWithPartners`/`searchWithPartnerOrders`: 협력사/발주 하위리스트 포함(상세 페이지 직접 사용 아님).

### 2.6 delete (견적서 삭제) — :539-576
- 협력사 발주서(POD) cascade: `spShipmentService.deleteByPartnerOrderDocumentId` → 발주서 첨부 삭제 → POD 삭제.
- 협력사 견적 cleanup: PEI 첨부(`partner_estimate_item` ref) 삭제 → PED `deleteAll`(PEI는 cascade).
- 견적서 첨부 삭제 → `estimateDocumentRepository.delete`(items cascade).

### 2.7 updateStatus — :581-598
- `sp_estimate_document.status` 갱신 + **상품 `g5_shop_item.it24`에 동일 status 미러**(:591-596).

### 2.8 협력사 견적 항목 CRUD
- `createPartnerEstimateItem`(:618-651): estimate_item + mbNo로 PED·PEI upsert. selectedPrice/status(빈값이면 DEFAULT)/memo 설정.
- `createPartnerOrderBatch`(:666-671): DTO별 `createPartnerEstimateItem` 반복 → **협력사 견적요청(_batch)의 실체**.
- `deletePartnerOrderBatch`(:677-730): `(estimateItemId, mbNo)`로 PEI 조회 → 선정된 estimate_item의 `selected_partner_estimate_item` 해제 → PEI 첨부·PEI 삭제 → PED에 PEI 0개면 PED 삭제.

### 2.9 협력사 선정 (selectPartner) — :996-1133
- `selectPartnerEstimateItems(List<SpEstimatePartnerSelectionDTO>)`(:1004-1093):
  - `partnerEstimateItemId`와 `orderPartnerEstimateItemId` 동시 지정이면 전체 거부(:1010-1016).
  - order 파라미터 있으면: `order_partner_estimate_item` FK + `order_selected_price`에 **선택 시점 협력사가 박제**(:1054-1063).
  - 둘 다 null이면: 견적 선정 해제(`selected_partner_estimate_item=null`)(:1067-1071).
  - `partnerEstimateItemId`면: 견적 선정(`selected_partner_estimate_item` 세팅)(:1073-1081).
  - `resolvePartnerEstimateItem`(:1098-1107): PEI가 해당 estimate_item 소속인지 검증(불일치 시 null).
- BOM 검토는 항상 **견적 트랙**(partnerEstimateItemId / null). 발주 트랙은 BOM 발주 페이지 전용.

### 2.10 협력사용 견적서 상세 (비교탭) — :794-899
- `getEstimateDocDetailForAllPartners(id)`(:807-836): `ensureRequiredPartners` → `syncExternalSelectedPrices` → PED별 `buildEstimateDocDetail` → `List<SpPartnerEstimateDocDetailDTO>`.
- `buildEstimateDocDetail`(:851-899): 문서정보 + `findDetailItemsForPartner(docId, pedId)`(estimate_item ⨝ pcb_parts ⨝ partner_estimate_item flat) + PEI 첨부.

## 3. SpItemService — service/SpItemService.java
- `create`(:54-86): 상품+장바구니 upsert(SpEstimateService.create의 1~2단계와 동일 정책, PHP itemformupdate/cartupdate 재현).
- `getDetail`/`update`(:88-108).
- **`delete(itId)`(:116-141)**: cart/doc/item 중 하나라도 있으면 진행, 셋 다 없으면 dataNotFound.
  - 견적서 있으면 `spEstimateService.delete(ed.id)`(2.6 전체 cascade).
  - 장바구니 있으면 주문데이터(`g5_shop_order_data`) 삭제 → cart 삭제 → **형제 cart 없으면 `g5_shop_order` 삭제**.
  - 상품 삭제. **결제 여부 가드 없음**(프론트 2단계 확인에 위임, SpItemResource:53 주석).

## 4. Repository — repository/SpEstimateDocumentRepositoryImpl.java (QueryDSL)

### 4.1 findEstimateList — :64-117 (목록/_search)
- FROM `sp_estimate_document` LEFT JOIN `g5_shop_cart`(on it_id) → `cart.shopOrder`(g5_shop_order), `cart.member`(g5_member).
- `itemCount`는 `sp_estimate_item` 서브쿼리 count.
- partnerMbNo 있으면 PED exists 서브쿼리(협력사용).
- `buildSearchCondition`(:140-150): itId/status eq.
- ORDER BY writeDate DESC, offset/limit.

### 4.2 findDetailByItId — :171-192 (상세)
- `selectFrom(doc)` + fetchJoin: items, item.pcbPart, item.selectedPartnerEstimateItem(+partnerMember=g5_member), shopItem, shopCart, shopCart.shopOrder, shopCart.member. ORDER BY item.id ASC.
- `findDetailById`(:152-169)는 selectedPartnerEstimateItem fetch 없음(비교탭 base용 — 선정 정보는 `selectedPartnerEstimateItemId`로 충분).

### 4.3 findDetailItemsForPartner — :488-511 (비교탭 항목)
- estimate_item ⨝ pcb_parts ⨝ partner_estimate_item(pedId 한정) flat → `SpPartnerEstimateDocDetailDTO.ItemDTO` 생성자 프로젝션. orderPartnerEstimateItem(opei) LEFT.

## 5. Mapper — mapper/SpEstimateMapper.java (MapStruct)
- `toDetailDTO`(:32-38): `itName ← shopItem.itName`, `mbName/mbEmail/mbTel/mbHp ← shopCart.member.*`.
- `toEstimateItemDTO`(:40-49): JSON 컬럼(`analysisMeta/selectedPrice/confirmedPrice/orderSelectedPrice/orderConfirmedPrice`)을 `parseJson`으로 객체화. `selectedPartnerEstimateItemId ← selectedPartnerEstimateItem.id`, `selectedPartnerEstimateItemDetail ← selectedPartnerEstimateItem`.
- `updateEstimateItemEntity`(:99-109): `orderSelectedPrice`는 null이면 IGNORE(서버 박제값 보존).
- `parseJson`(:120-130): 실패 시 원문 문자열 반환.

## 6. 엔티티(테이블) 요약
컬럼 전체는 [bom-review-detail-data.md](./bom-review-detail-data.md) 참고. 핵심:
- **sp_estimate_document**(:9) — 견적서. items(cascade ALL+orphan), partnerEstimateDocuments. it_id로 shopItem/shopCart 조인.
- **sp_estimate_item**(:9) — `analysis_meta`/`selected_price`/`confirmed_price`/`order_selected_price`/`order_confirmed_price`(전부 TEXT/JSON), `selected_partner_estimate_item_id`/`order_partner_estimate_item_id`(FK), `item_margin_rate`.
- **sp_partner_estimate_document** — UK(estimate_document_id, mb_no). 협력사 견적서.
- **sp_partner_estimate_item** — UK(estimate_item_id, partner_estimate_document_id). `selected_price`(JSON), `date_code`, `external_synced_at`. mb_no로 g5_member 조인.
- **g5_shop_item**(50개 it_* 필드) — `it_id`(PK), `it_name`, `it24`(상태 미러), `it_member_*`.
- **g5_shop_cart** — `ct_id`(PK), `od_id`, `mb_id`, `it_id`, `it_name`. shopOrder/shopItem/member 조인.
- **g5_shop_order** — `od_id`(PK), `od_receipt_price`(결제액), `od_receipt_time`, `od_status`.
- **g5_member** — `mb_no`(PK), `mb_id`/`mb_name`/`mb_email`/`mb_hp`/`mb_tel`, `mb_2`(협력사 표시명), `mb_14`(분류), `mb_level`(권한), `mb_partner_auth`.
- **pcb_parts** — `doc_id`. 부품 마스터(prices/images/specs 하위).
- **sp_file** — `ref_type`+`ref_id` 다형 참조 + 인덱스.

## 7. 부품 검색 (PcbPartsResource — ES/외부 연동)
- `_searchMultiSource`(:152, Mono): 여러 소스(samplepcb/digikey/unikeyic) 멀티 검색. PartSearchModal이 소스별 `items` 평탄화.
- `_searchExactMatch`(:94, Mono): partName(+manufacturer) 정확 매칭. 수동 추가 후 docId 폴백 조회.
- `_savePart`(:58): `PcbPartsSearch` 저장(ES 색인). 수동 부품 추가.
- `_searchExternalBatch`(:162): 외부 시세 배치 — `syncExternalSelectedPrices`가 사용.

## 8. 인증/보안
- `@JwtAuth` + `JwtAuthenticationFilter`/`JwtTokenProvider`/`JwtUserPrincipal`. principal에서 `getSub()`(mbId)/`getMbNo()`/`getMbLevel()`.
- `searchWithEstimate`(:127-133)처럼 `mbLevel != 10`이면 partnerMbNo 강제 — 협력사 데이터 격리. 단 **선정/저장 단계의 행위자 검증은 없음**(프론트 역할 게이팅에 의존).

## 9. 미해결 / 주의
- `selectPartnerEstimateItems`·`create`·`delete`는 호출자 역할/소유 검증을 하지 않음 — 인증만 통과하면 임의 견적서 수정 가능(프론트 ADMIN 게이팅에만 의존).
- `_searchMultiSource`/`searchExternalBatch`의 외부 소스 응답 스키마는 본 분석에서 미정독(PcbPartsMultiSearchService 내부) — 필요 시 추가 분석.
- 견적/발주 2트랙(`selected_*` vs `order_*`)이 동일 테이블에 공존 — BOM 검토는 견적 트랙만, BOM 발주는 order 트랙. 혼동 주의.
