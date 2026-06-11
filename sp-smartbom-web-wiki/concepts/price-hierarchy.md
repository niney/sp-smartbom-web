# 가격 계층

BOM 검토, 견적, 발주 관리 전반에서 사용되는 횡단 개념.

## 작동 방식

SmartBOM은 캐스케이딩 계층으로 판매가를 계산한다 (첫 번째 매칭 적용):

1. **가격 오버라이드** (`analysisMeta.priceOverride.unitPrice`) — 관리자가 단가를 직접 설정. 개별 마진율 초기화.
2. **개별 마진율** (`itemMarginRate`) — 항목별 퍼센트 마크업. 가격 오버라이드 초기화.
3. **전체 마진율** (`globalMarginRate`) — 개별 오버라이드가 없는 모든 항목에 적용되는 견적 레벨 퍼센트.
4. **원가** — 선택된 가격 단계의 유통사 단가. 마진이 적용되지 않으면 그대로 사용.

**계산식:** `판매가 = 원가 * (1 + 마진율 / 100)`

## 세트수량 반영 가격 — 수량 박제 모델 (2026-06)

세트수량 처리는 **수량 박제(materialization)** 방식이다. 파생 계산이 아니라 수량 자체를 바꾼다:

- 세트/예비수량 변경 확정 시 `applySetQuantities`가 행 주문수량(`selectedPrice.qty`)을
  `max(BOM수량 × (세트+예비), MOQ)`로 **양방향 일괄 재설정**하고 가격구간을 재계산한다.
- 소계·합계·마진은 항상 단순 `판매가 × 수량` — `getSetAware*` 류 파생 계산 계열은 제거됨(재도입 금지).
- 더 높은 수량으로 유리한 브레이크 단계에 진입하면 단가가 *낮아질* 수 있다(가격구간 재검색).
- 협력사 확정(lock) 항목은 박제 대상에서 제외, 미달 시 경고로 유도.

상세 흐름과 `qty` 의미 함정은 [세트수량 박제](set-quantity-stamping.md) 참조.

## 마스터딜러 마진 박제

[마스터딜러](../topics/master-dealer.md) 2단 중개에서는 위 계층과 **별개의 마진**이 한 겹 더 얹힌다.
마스터딜러가 관리자에게 회신하는 가격 = **하위 협력사 선정가 × (1 + margin_rate/100)**.

- 백엔드 `applyMargin(subSelectedPriceJson, marginRate)`이 하위 선정 PEI의 `selected_price` JSON에서
  `unitPrice`만 마진 적용해 마스터딜러 PEI의 `selected_price`에 **박제 저장**한다.
- 따라서 **상위가 보는 가격(마진 포함)과 하위가 보는 가격(마진 전)이 분리·고정**된다. 하위 단가가 나중에
  바뀌어도 이미 회신한 상위 가격은 변하지 않는다.
- 가격을 다루는 변경은 이 박제 흐름을 깨지 않아야 한다. 상세는 [마스터딜러 중개 구조](master-dealer-intermediation.md).

## 구현 위치

- `src/services/priceService.ts` — 모든 계산 함수
- `src/views/BomReview.vue` — 오버라이드, 마진, 세트/예비수량 설정 UI
- `src/components/bom/BomOrderPanel.vue` — 마진 표시가 있는 주문 요약
- (백엔드) `SpEstimateService.applyMargin` — 마스터딜러 마진 박제

## 관련 토픽

- [BOM](../topics/bom.md) — 가격 계산의 주요 소비자
- [서비스 & API](../topics/services-api.md) — priceService 구현 상세
- [마스터딜러](../topics/master-dealer.md) — 중개 마진 박제
