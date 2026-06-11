# 세트수량 박제 (수량이 단일 진실)

BOM 검토, RFQ, 가격 계산에 걸친 횡단 개념. 2026-06-11 확정된 모델.

## 패턴

세트수량/예비수량은 **파생 계산이 아니라 수량 박제(materialization)**로 반영한다.
세트/예비수량 변경(@change 확정) 시 `applySetQuantities`(`src/views/BomReview.vue`)가
행 주문수량을 `max(BOM수량 × (세트+예비), MOQ)`로 **양방향 일괄 재설정**하고 가격구간을
재계산한다. 이후 소계·합계·마진은 항상 단순 `판매가 × 수량`이다.

이전에는 `getSetAware*` 파생 계산 계열(priceService)이 표시 시점에 세트수량을 곱했으나,
저장값과 표시값이 어긋나는 문제로 제거되었다. **재도입하지 말 것.**

## 핵심 함정: `sp_estimate_item.qty`의 의미가 저장 주체마다 다르다

- **vueline(고객, spSmartBomV2) 저장**: `qty` = BOM 1세트당 수량 (`analysisMeta`에 qty 없음)
- **sp-smartbom-web(관리자 BomReview) 저장**: `qty` = 주문수량(`selectedPrice.qty`)

이 차이 때문에 qty 컬럼 기반 계산(비교 탭 필요수량 표시 등)이 vueline 저장 문서에서
1세트 수량으로 잘못 동작한 전례가 있다.

**규칙:**
- 주문수량이 필요하면 → `selected_price.qty`(박제값) 파싱 우선 (백엔드 `SpEstimateService.resolveOrderQty` 패턴)
- BOM 1세트 수량이 필요하면 → `analysisMeta.qty` (없으면 `item.qty` fallback)

## 인스턴스

- **2026-06-11** in [BOM](../topics/bom.md): 세트수량 박제 전환(9d7bb87) — applySetQuantities 일괄 재설정,
  getSetAware* 제거, 미달 행 "조립 가능 N/M세트" 경고, 구버전(미박제) 문서 배너 + [수량 일괄 반영] 버튼.
- **2026-06-11** in [RFQ](../topics/rfq.md): RFQ 상세 세트수량 반영(55b84fb) — `rfqQty.ts`로 필요수량
  계산, 미입력 항목 기본값 보정, 미달 경고. 단 **견적 비교 탭 반영(e278168)은 롤백됨(c7888f8)** —
  추천은 최저 단가 단일 기준으로 복원, 비교 탭 카드 필요수량은 박제된 `selected_price.qty` 기준 표시만 유지.
- **2026-06-11** in [서비스 & API](../topics/services-api.md): priceService에서 파생 계산 계열 제거(-97줄 수준 축소).

## 의미

"표시 시점 파생 계산"과 "저장 시점 박제" 중 박제를 선택했다 — 수량이 단일 진실(single source of truth)이
되어 합계 정합성 검증이 단순해지고, 협력사 회신·발주·비교 등 하류 흐름이 같은 수량을 본다.
대가는 마이그레이션 부담: 구버전(미박제) 저장 문서는 로드 시 자동 변환하지 않고
BomReview 배너의 [수량 일괄 반영]으로만 전환한다. 협력사 확정(lock) 항목은 박제 대상에서 제외하고
경고(재요청 안내)로 유도한다.

## 관련 토픽

- [BOM](../topics/bom.md) — 박제 진입점(applySetQuantities), 미달 경고, 마이그레이션 배너
- [RFQ](../topics/rfq.md) — 필요수량 보정(rfqQty.ts), 비교 탭 롤백 이력
- [서비스 & API](../topics/services-api.md) — priceService 정리
- [가격 계층](price-hierarchy.md) — 수량 변경 시 가격구간 재계산
