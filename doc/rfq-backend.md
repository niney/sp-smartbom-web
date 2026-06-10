# RFQ 내역 — 백엔드 전수 분석

RFQ 내역(리스트 + 상세)이 호출하는 모든 백엔드 코드의 전수 분석. 협력사 견적서(PED)/견적 항목(PEI) 중심.
프론트는 [rfq-history.md](./rfq-history.md)/[rfq-detail.md](./rfq-detail.md), 데이터 매핑은 [rfq-data.md](./rfq-data.md).
공통 엔티티/매퍼/일부 서비스는 BOM 검토 백엔드 문서([bom-review-detail-backend.md](./bom-review-detail-backend.md))와 공유한다.

## 1. RFQ가 호출하는 엔드포인트

| 화면/동작 | 메서드 · 경로 | Resource | Service |
|-----------|---------------|----------|---------|
| RFQ 내역 리스트(관리자·협력사) | `GET /api/spEstimates/_searchWithPartners` | SpEstimateResource:126 `searchWithEstimate` | `searchWithPartners` |
| RFQ 상세 조회 | `GET /api/spPartnerEstimates/partnerEstimateDocuments/{pedId}` | SpPartnerEstimateResource:87 | `getEstimateDocDetailByPartnerDoc` |
| RFQ 상세 저장/상태변경 | `POST /api/spPartnerEstimates/partnerEstimateDocuments/{pedId}` | :94 | `updateEstimateDocByPartnerDoc` |
| (BOM검토)개별 RFQ 모달 기존 조회 | `GET /api/spEstimates/{estimateItemId}/partnerEstimateItems` | SpEstimateResource:90 | `searchPartnerEstimateItems` |
| (BOM검토)RFQ 요청/해제 | `POST /api/spPartnerEstimates/_batch`, `/_batch/delete` | :117,124 | `createPartnerOrderBatch`, `deletePartnerOrderBatch` |

**미사용(존재하나 RFQ 화면이 직접 호출 안 함, 참고)**: `getDetail({estimateItemId}/{mbNo})`, `/_search`(PEI), `/estimates/_search`(PED list), `/estimateDocuments/_search`(협력사용 견적서 목록), `/estimateDocuments/{id}`(전 협력사 — 비교탭 전용), `updateEstimateDocForPartner`(estimate_document 기준), `updatePartnerEstimateDocStatus`.

## 2. RFQ 내역 리스트 — searchWithEstimate

### 2.1 컨트롤러 — SpEstimateResource.searchWithEstimate (:126-133)
```java
@GetMapping("/_searchWithPartners")
public CCPagingResult<SpEstimateListDTO> searchWithEstimate(Pageable, SpEstimateSearchParam, JwtUserPrincipal principal) {
    if (principal.getMbLevel() != 10) {                       // 관리자(10)가 아니면
        searchParam.setPartnerMbNo(principal.getMbNo());      // 본인 mbNo로 강제 → 협력사 격리
    }
    return spEstimateService.searchWithPartners(pageable, searchParam);
}
```
- 핵심: **데이터 격리는 컨트롤러에서 mbLevel로 결정**. 관리자=전체, 협력사=본인 PED만.
- `SpEstimateSearchParam`: `itId`, `status`, `partnerMbNo`(hidden, JWT가 세팅), `q`/페이징(부모 `SearchParam`).

### 2.2 서비스 — searchWithPartners (SpEstimateService:519-524)
- `findEstimateListWithPartners` + `countEstimateList` → `PagingAdapter.toCCPagingResult`.

### 2.3 리포지토리 — findEstimateListWithPartners (SpEstimateDocumentRepositoryImpl:262-298)
2단계로 구성:
1. `findEstimateList(pageable, searchParam)`(:64-117) — 견적서 페이징.
   - FROM `sp_estimate_document` LEFT JOIN `g5_shop_cart`(it_id) → shopOrder(g5_shop_order), member(g5_member). itemCount = sp_estimate_item 서브쿼리.
   - **`partnerMbNo`가 있으면**(=협력사) `EXISTS(sp_partner_estimate_document WHERE ped.estimate_document=doc AND ped.mb_no=partnerMbNo)` 필터(:73-79) → 그 협력사 PED가 달린 견적서만.
   - ORDER BY `doc.write_date` DESC.
2. 결과 docIds로 PED 조회(:281-285): `selectFrom(ped).leftJoin(ped.member).where(ped.estimateDocument.id in docIds [AND ped.mbNo=partnerMbNo if 협력사])`.
   - `toPartnerEstimateDTO`(:300-305): `BeanUtils.copyProperties(ped, dto)` + `partnerName = member.mbName`.
   - 견적서별 `partnerEstimates[]`로 그룹핑(:287-295).
- 결과: 관리자=견적서+전체 협력사 PED, 협력사=견적서(자기 PED 달린 것)+자기 PED 1개.

## 3. RFQ 상세 조회 — getEstimateDocDetailByPartnerDoc

### 3.1 컨트롤러 (SpPartnerEstimateResource:87-90)
`GET /partnerEstimateDocuments/{pedId}` → `getEstimateDocDetailByPartnerDoc(pedId)`.

### 3.2 서비스 (SpEstimateService:842-848 → buildEstimateDocDetail:851-899)
- `partnerEstimateDocumentRepository.findById(pedId)` → 없으면 dataNotFound.
- `buildEstimateDocDetail(ped)`:
  - estimate_document 조회(ped.estimateDocument.id).
  - 문서 DTO 채움: id, itId, itName(`shopItem.itName`), status(**PED.status**), expectedDelivery/totalAmount/finalAmount/memo(estimate_document), partnerName(`ped.member.mbName`), mbNo, write/modifyDate.
  - 문서 첨부: `sp_file`(ref_type=estimate_document).
  - **항목**: `findDetailItemsForPartner(doc.id, ped.id)`.
  - PEI 첨부 일괄: `sp_file`(ref_type=partner_estimate_item, ref_id in peiIds).

### 3.3 리포지토리 — findDetailItemsForPartner (SpEstimateDocumentRepositoryImpl:488-511)
```
SELECT (ei.id, ei.pcb_part_doc_id, ei.qty, ei.analysis_meta, ei.selected_price,
        opei.id, ei.order_selected_price, ei.order_confirmed_price,
        pp.part_name, pp.description, pp.manufacturer_name, pp.parts_packaging, pp.size, pp.moq, pp.price, pp.offer_name,
        pei.id, pei.selected_price, pei.status, pei.memo, pei.date_code, pei.delivery_date, pei.write_date, pei.modify_date)
FROM sp_estimate_item ei
  LEFT JOIN ei.pcbPart pp
  LEFT JOIN ei.orderPartnerEstimateItem opei
  JOIN sp_partner_estimate_item pei ON pei.estimateItem = ei AND pei.partnerEstimateDocument.id = :pedId
WHERE ei.estimate_document.id = :docId
ORDER BY ei.id ASC
```
→ `SpPartnerEstimateDocDetailDTO.ItemDTO` 생성자 프로젝션(JSON 필드 parseJson). **INNER JOIN pei** 이므로 그 협력사 PEI가 있는 견적 항목만 나온다(필수 협력사면 전 항목).

## 4. RFQ 상세 저장/상태변경 — updateEstimateDocByPartnerDoc

### 4.1 컨트롤러 (SpPartnerEstimateResource:94-98)
`POST /partnerEstimateDocuments/{pedId}` body `SpPartnerEstimateDocUpdateDTO` → `updateEstimateDocByPartnerDoc(pedId, dto)`.

### 4.2 서비스 — doUpdateEstimateDoc (SpEstimateService:928-990)
- `partnerEstimateDocumentRepository.findById(pedId)` → 없으면 dataNotFound.
- **문서 레벨(PED)**(:940-953): estimatePrice/status/memo/deliveryDate를 **null 아닌 것만** 갱신 + modifyDate. → `partnerEstimateDocumentRepository.save`.
- **항목 레벨(PEI)**(:956-986): `updateDTO.items`가 있으면 각 item에 대해
  `findByEstimateItemIdAndPartnerEstimateDocumentId(estimateItemId, ped.id)`로 PEI 조회 → 없으면 skip,
  있으면 selectedPrice/status/memo/dateCode/deliveryDate를 null 아닌 것만 갱신 + modifyDate → save.
- 끝에 `buildEstimateDocDetail(ped)`로 재조회 반환(프론트가 갱신값 수신).
- **상태만 변경**(RfqDetail.handleStatusChange)도 같은 메서드 — items 없이 status만 전달.

## 5. (BOM검토 경유) 개별 RFQ 관련 서비스
RFQ 내역 화면은 아니지만 RFQ "요청"의 백엔드(흐름 연결):
- `searchPartnerEstimateItems`(:763-769) → `findPartnerEstimateItemList`(아래 6.1). PartRfqModal이 기존 요청 확인에 사용.
- `createPartnerOrderBatch`(:666-671) → `createPartnerEstimateItem`(:618-651): PED(estimate_document_id+mb_no) upsert + PEI(estimate_item_id+ped) upsert(status 기본 `협력사 견적접수`). → **RFQ/협력사 견적요청이 PED/PEI를 만드는 지점**.
- `deletePartnerOrderBatch`(:677-730): (estimateItemId,mbNo)로 PEI 조회 → 선정 해제 → PEI 첨부·PEI 삭제 → PED에 PEI 0개면 PED 삭제.

## 6. 협력사 PEI/PED 리포지토리 (SpPartnerEstimateItemRepository)

### 6.1 커스텀 쿼리 (RepositoryImpl)
- **findPartnerEstimateItemList**(:31-53): PEI 목록. `select(pei.id, ei.id, pei.mb_no, pei.status, pei.memo, pei.selected_price, pei.write/modify_date, member.mb_id/name/nick/email/hp)` FROM pei LEFT JOIN estimateItem, member. where `buildSearchCondition`. ORDER BY pei.write_date DESC. → `SpPartnerEstimateItemListDTO` 생성자 프로젝션.
- **findPartnerEstimateItemDetail**(:69-87): 단건. where `ei.id=estimateItemId AND pei.mb_no=mbNo`. → `SpPartnerEstimateItemDetailDTO`.
- **findPartnerEstimateDocList**(:108-150): PED 목록. FROM ped JOIN estimateDocument doc LEFT JOIN doc.shopItem, ped.member. 프로젝션에 `itemCount`(eiCount 서브쿼리), `partnerItemCount`(peiCount 서브쿼리), ped.estimate_price/delivery_date 등 → `SpPartnerEstimateDocListDTO`. where mbNo/status.
- `buildSearchCondition`(PEI, :89-106): estimateItemId / partnerEstimateDocumentId / mbNo / status eq.

### 6.2 파생 쿼리 메서드 (Repository 인터페이스)
- `findByEstimateItemId`, `findByEstimateItemIdIn`(삭제 cleanup), `findByEstimateItemIdAndMbNo`(batch delete 키), `findByEstimateItemIdAndPartnerEstimateDocumentId`(상세 저장 시 PEI 매칭), `countByPartnerEstimateDocumentId`(PED 잔여 PEI), `findByPartnerEstimateDocumentId`(PED 하위 PEI).
- `findByPartnerEstimateDocumentIdInWithPart`(JPQL, :26-30): PEI + estimateItem + pcbPart fetch join. **외부 시세 동기화(syncExternalSelectedPrices)** 전용.
- `syncExternalSelectedPrices`의 가격구간 계산 수량은 **세트 반영**(`resolveSetAwareQty` = max(주문수량, analysisMeta.qty × (세트+예비))) — 협력사가 RFQ 상세에서 회신하는 수량 기준과 일치시킴. 세트 정보 없는 견적서는 주문수량 그대로.

## 7. 엔티티 (테이블) — RFQ 핵심
컬럼 전체는 [rfq-data.md](./rfq-data.md) / [bom-review-detail-data.md](./bom-review-detail-data.md).
- **sp_partner_estimate_document (PED)**: id, estimate_document_id(FK), mb_no, status, estimate_price, memo, delivery_date, write/modify_date. **UK(estimate_document_id, mb_no)**. member(mb_no→g5_member).
- **sp_partner_estimate_item (PEI)**: id, estimate_item_id(FK), partner_estimate_document_id(FK), mb_no, selected_price(JSON), status, memo, date_code, delivery_date, external_synced_at, write/modify_date. **UK(estimate_item_id, partner_estimate_document_id)**. member(mb_no→g5_member).
- **g5_member**: mb_no(PK), mb_id/name/nick/email/hp/tel, mb_2(협력사 표시명), mb_14(분류), mb_partner_auth, mb_level.
- **sp_estimate_document / sp_estimate_item / g5_shop_item / g5_shop_cart / g5_shop_order / pcb_parts / sp_file**: BOM 검토 문서 참조.

## 8. 인증 / 데이터 격리
- `@JwtAuth` + `JwtUserPrincipal(sub=mbId, mbName, mbLevel, mbNo)`. JWT는 그누보드 `/api/login`이 발급, claims `mbName/mbLevel/mbNo`(`JwtTokenProvider:56-65`).
- **격리는 리스트 컨트롤러(searchWithEstimate)에서만**: mbLevel!=10이면 partnerMbNo=mbNo. 
- **RFQ 상세(getEstimateDocDetailByPartnerDoc / updateEstimateDocByPartnerDoc)는 pedId만으로 동작 — 호출자가 그 PED 협력사인지 서버 검증 없음**. 관리자 대리 입력이 되는 이유이자, 협력사가 타 PED id를 알면 접근 가능한 잠재 취약점.

## 9. 미해결 / 주의
- `SearchParam`(부모) 필드(q/page/size/sort)는 미정독 — 페이징·검색어 표준 파라미터로 추정.
- PED 기준 경로(`partnerEstimateDocuments/{pedId}`)와 estimate_document 기준 경로(`estimateDocuments/{id}` + mbNo)가 공존 — RFQ 상세는 PED 기준 사용, 비교탭은 estimate_document 기준(`getEstimateDocDetailForAllPartners`).
- 상세 저장은 PEI가 이미 있어야 갱신(없으면 skip) — PEI 생성은 RFQ 요청(`_batch`)/필수협력사 보장에서만. 즉 요청 안 받은 협력사는 상세에서 새로 만들 수 없음.
