# RFQ 내역 (리스트 페이지)

협력사 견적요청(RFQ)이 발생한 견적서들과 그에 달린 협력사 견적서를 보는 목록 화면. 관리자/협력사가 같은 라우트를 쓰되 역할에 따라 다른 컴포넌트로 렌더된다.

> 관련 전수 문서: 백엔드 [rfq-backend.md](./rfq-backend.md) · 데이터 매핑 [rfq-data.md](./rfq-data.md) · 상세(협력사 입력) [rfq-detail.md](./rfq-detail.md) · 견적 비교 [quote-comparison.md](./quote-comparison.md).

## 0. 개념

- **RFQ 내역**은 BOM 검토에서 협력사 견적요청(일괄 또는 개별 RFQ)을 한 건들이 쌓이는 목록이다.
- **관리자**: 견적서별로 어떤 협력사들에게 요청했고 각 협력사 견적이 어떤 상태/금액인지 한눈에 본다. 비교/검토로 이동하는 진입점.
- **협력사(PARTNER)**: 자신에게 들어온 견적요청만 본다(다른 협력사 건은 안 보임).
- 견적 회신을 받은 뒤 BOM 검토의 **견적 비교 탭**에서 선정한다(이 목록은 그 진입 동선의 일부).

## 1. 라우트 · 역할 분기

`src/router/index.ts:89-98` — name `RfqHistory`, path `rfq-history`, `meta.requiredRoles: ['ADMIN','PARTNER']`.
컴포넌트는 동적 분기:
```ts
component: () => {
  const { role } = useCurrentUser()
  return role.value === 'ADMIN'
    ? import('../views/RfqHistory.vue')
    : import('../views/RfqHistoryPartner.vue')
}
```
- 상세 행 클릭 시 `RfqDetail`(name, path `rfq-history/:id`)로 이동 — 본 문서 범위 밖(상세 페이지).

## 2. 공통 데이터 소스

두 화면 모두 동일 호출:
```
GET /api/spEstimates/_searchWithPartners?page=&size=&q=&status=
```
- 응답: `EstimateDocSearchResponse`(`RfqHistory.types.ts:107`) → `data: EstimateDoc[]`, `totalCount`.
- 백엔드: `SpEstimateResource.searchWithEstimate`(:126-133) → **`mbLevel != 10`이면 `searchParam.partnerMbNo = principal.mbNo`로 강제** → `SpEstimateService.searchWithPartners` → `findEstimateListWithPartners`.
  - `findEstimateList`(페이징, partnerMbNo 있으면 해당 협력사 PED exists 필터) + `countEstimateList`.
  - 이후 docIds로 PED 조회하여 `partnerEstimates[]` 채움(`toPartnerEstimateDTO`: PED 필드 + `partnerName = member.mbName`).
- **관리자는 partnerMbNo 미지정 → 전체 협력사 견적서가 그룹에 붙음. 협력사는 본인 PED만**(동일 API가 권한으로 격리).

### EstimateDoc / PartnerEstimate (응답 구조)
- `EstimateDoc`(types:84): id, itId, itName, status, expectedDelivery, totalAmount, finalAmount, memo, globalMarginRate, itemCount, writeDate, mb*(고객), `partnerEstimates: PartnerEstimate[]`.
- `PartnerEstimate`(types:72): id(=PED id), mbNo, partnerName, status, estimatePrice, memo, deliveryDate, writeDate, modifyDate.

## 3. 관리자 화면 — RfqHistory.vue

### 검색/페이징
- `searchQuery`(q) + `searchStatus`(status) 필터. 상태 옵션(:144-150): `협력사 견적요청`/`견적완료`/`발주 확정`/`배송 중`/`완료`/`취소`.
- `handleSearch`로 page=1 리셋 후 `fetchOrders`. 페이지네이션(pageSize 10).

### 2단계 그룹 테이블
- **그룹 헤더 = 견적서(EstimateDoc)**: 펼침 화살표 / 아이템명(+협력사 N개) / 상태 / 항목 수 / 요청일.
  - 행 클릭 → `goToBomReview` → `BomReview`(itId)로 이동.
  - "비교" 버튼 → `goToComparison`(stopPropagation) → `BomReview`(itId, `query.tab='comparison'`).
  - `expandedGroups`: orders 로드 시 전부 펼침(`watch(orders, immediate)`, :60-64). `toggleGroup`로 개별 토글.
- **서브행 = 협력사 견적서(PartnerEstimate)**: 협력사명 / 상태 / 금액(estimatePrice) / 납기일(deliveryDate) / 요청일(writeDate).
  - 행 클릭 → `goToDetail(partner)` → `RfqDetail`(partner.id).
- **기본 협력사 분리**(:13-22): `DEFAULT_PARTNER_MB_NOS = {6035, 6036, 6045}`(Digikey/UniKeyIC/SamplePCB). 
  - 일반 협력사(`regularPartners`)는 항상 표시.
  - 기본 협력사(`defaultPartners`)는 "기본 협력사 N개 보기/숨기기" 토글행 뒤에 **기본 접힘**(`expandedDefaultPartners`, :74-83). 외부 시세로 자동 채워지는 3사라 시각적으로 분리.

### 표시 헬퍼
- `formatDate`(moment YYYY-MM-DD), `formatPrice`(0/null이면 '-'), `statusStyle`(상태별 배지 색상, `utils/statusStyle.ts`).

## 4. 협력사 화면 — RfqHistoryPartner.vue

- 동일 API/검색/페이징. 단 **그룹 없는 단일 평면 테이블**.
- 각 행 = 견적서(EstimateDoc)이지만 표시값은 **자기 협력사 견적(`partnerEstimates[0]`)** 기준:
  - 견적명(itName) / 상태(`partnerEstimates[0].status || doc.status`) / 금액(`[0].estimatePrice`) / 납기일(`[0].deliveryDate`) / 요청일(doc.writeDate).
- 행 클릭 → `goToDetail(doc)` → `partnerEstimates[0]`가 있으면 `RfqDetail`(그 PED id)로 이동.
- 백엔드 partnerMbNo 격리 덕분에 `partnerEstimates`에는 본인 PED 하나만 옴(그래서 `[0]` 사용).

## 4.5 협력사 노출 메커니즘 (견적요청 → 협력사 RFQ 내역)

"BOM 검토에서 협력사 견적요청/RFQ를 한 뒤, 그 협력사로 로그인하면 RFQ 내역에 어떻게 노출되는가"의 전체 경로.

### (1) 인증 — 협력사 식별
- 협력사는 그누보드(`VITE_SAMPLEPCB_URL`)에 로그인 → 프론트 `authService.fetchToken`이 `GET /api/login`으로 **JWT 발급**.
- JWT claims: `sub`(mbId), `mbName`, `mbLevel`, **`mbNo`**(협력사 회원번호) — `JwtTokenProvider`가 추출해 `JwtUserPrincipal`로 보관.
- 프론트 `deriveRole`: `mbLevel !== 10` + `memberType`이 `파트너`/`기업` → **PARTNER** → 라우터가 `RfqHistoryPartner.vue`를 렌더.

### (2) 데이터 격리 — 백엔드가 본인 것만
- `RfqHistoryPartner`가 `_searchWithPartners` 호출 → `SpEstimateResource.searchWithEstimate`(:127-132):
  ```java
  if (principal.getMbLevel() != 10) {        // 협력사는 10이 아님
      searchParam.setPartnerMbNo(principal.getMbNo());   // 본인 mbNo로 강제
  }
  ```
- `findEstimateListWithPartners` → `findEstimateList`에서 **PED exists 필터**가 걸림(RepositoryImpl:73-79):
  ```
  WHERE EXISTS (sp_partner_estimate_document ped
                WHERE ped.estimate_document = doc AND ped.mb_no = :partnerMbNo)
  ```
  → **그 협력사의 PED(sp_partner_estimate_document)가 있는 견적서만** 목록에 나옴.
- 이어 `partnerEstimates`도 `ped.mb_no = partnerMbNo`로 본인 PED 하나만 채움 → 협력사 화면이 `partnerEstimates[0]`만 신뢰하는 이유.

### (3) 노출 조건 = "그 협력사의 PED 존재"
PED는 다음 시점에 생성된다(=노출되기 시작하는 시점):
- **협력사 견적요청(일괄, `PartnerQuoteModal` → `_batch`)** 또는 **개별 RFQ(`PartRfqModal` → `_batch`)** → `createPartnerEstimateItem` → `upsertPartnerDoc`가 PED + PEI 생성(status=`협력사 견적접수`).
- **필수 협력사 3사(6035/6036/6045)** 는 BOM 검토 저장 또는 비교탭 진입 시 `ensureRequiredPartners`가 자동으로 PED/PEI 생성 → **견적요청을 명시적으로 안 해도 항상 노출됨**.
- 따라서 **일반 협력사는 견적요청을 받은 견적서만, 기본 3사는 (저장된) 거의 모든 견적서가** 자기 RFQ 내역에 보인다.

### (4) 협력사가 보는 값
- 견적명 = `itName`(g5_shop_cart.it_name), 상태 = `partnerEstimates[0].status`(=PED.status, 초기 `협력사 견적접수`), 금액 = `estimatePrice`(PED), 납기 = `deliveryDate`(PED), 요청일 = 견적서 writeDate.
- 견적가/납기 등은 PED/PEI가 비어 있으면 `-`. 협력사가 실제 견적을 채우는 것은 행 클릭 후 **RfqDetail(상세)** 에서(다음 분석 대상).

### 한 줄 요약
> 관리자가 BOM 검토에서 견적요청하면 그 협력사 mbNo의 PED/PEI가 생기고, 협력사 로그인 시 JWT의 mbNo로 백엔드가 "내 PED가 달린 견적서"만 필터링해 RFQ 내역에 노출한다. 기본 3사는 저장만 해도 자동 노출된다.

## 5. 두 화면 비교

| 항목 | 관리자(RfqHistory) | 협력사(RfqHistoryPartner) |
|------|--------------------|---------------------------|
| 테이블 | 2단계 그룹(견적서▸협력사) | 평면(견적서=자기 견적) |
| 협력사 표시 | 전체(기본3사 접힘 분리) | 본인 1건만 |
| 그룹 헤더 클릭 | BomReview 이동 | — |
| 비교 버튼 | BomReview comparison 탭 | 없음 |
| 행 클릭 | 협력사행 → RfqDetail | 행 → RfqDetail(본인 PED) |
| 데이터 격리 | 전체 | partnerMbNo=본인(백엔드 강제) |

## 6. 미해결 / 다음
- 행 클릭으로 진입하는 **`RfqDetail`(상세)** → [rfq-detail.md](./rfq-detail.md)에서 분석 완료.
- 상태→색상 매핑(`statusStyle.ts`)은 [rfq-data.md](./rfq-data.md) §7에 정리(정규식 우선순위 매칭).
- 상태값 집합(`협력사 견적요청`~`완료`/`취소`)의 전이 주체·시점 중 일부(발주 확정/배송/완료)는 **BOM 발주·물류 단계**에서 더 드러남(다음 분석).
