# PCB 협력사 예상 배송일 — 선정 판단 신호

PCB 협력사 견적에 **예상 배송일(날짜)** 신호를 도입한다. 관리자/마스터딜러가 견적요청 시 **예상 배송일을
제시**(고객 견적의 예상 배송일을 가져와 prefill, 수정 가능)하고, 협력사가 견적 제출 시 **조정(필수 입력)** 하며,
관리자·마스터딜러는 선정 화면에서 **표시·비교·변경 여부**를 보고 선정 판단에 참고한다.
**자동 추천(최저가) 기준에는 반영하지 않는다**(BOM 견적비교 정책과 일관).

## 1. 핵심 모델

- **단위 = 절대 날짜**(YYYY-MM-DD). (이전 리드타임(일) 안에서 날짜 방식으로 전환됨)
- **두 값을 박제** (`sp_pcb_partner_order`):
  - `suggested_delivery_date` — 견적요청 시 관리자/MD가 제시한 예상 배송일. NULL=미제시.
  - `quoted_delivery_date` — 협력사가 회신한 예상 배송일. **협력사 필수 입력**. NULL=미회신.
- **변경 여부** = `quoted != null && suggested != null && quoted != suggested` (프론트에서 YYYY-MM-DD 비교).
- **비강제**: 협력사 화면에 "발주 확정 기준·조정 가능" 고지. 강제/검증 없음(단, 협력사 제출 시 날짜 자체는 필수).

### 날짜 방식의 약점과 보완 (의견 반영)
견적 단계의 절대 날짜는 발주일이 미정이라 기준 시점이 흔들린다(발주 지연 시 과거가 됨). 보완:
1. **지난 날짜 경고** — 선정 화면에서 이미 지난 예상일은 회색 취소선 + ⚠️ (신뢰도 낮음).
2. **발주 시 승계**(후속) — `quoted_delivery_date`를 발주 모달 `delivery_date` 기본값으로.
3. **고지 문구**에 "발주 확정 시점 기준" 명시.

## 2. 데이터

```
sp_pcb_partner_order
  + suggested_delivery_date DATE NULL   -- 견적요청 제시 기준값(AFTER memo)
  + quoted_delivery_date    DATE NULL   -- 협력사 회신값(필수)
```
- 마이그레이션(수동 적용 + 백엔드 재시작): `alter_sp_pcb_partner_order_delivery_date.sql`. **백필 없음**.
- 날짜는 `sp_pcb_partner_order_document.delivery_date`와 동일 패턴(`java.util.Date` + DATE 컬럼, @Temporal 없음, JSON은 "YYYY-MM-DD" 문자열 ↔ Date).

## 3. 백엔드 (samplepcb_xpse)

| 위치 | 변경 |
|------|------|
| `SpPcbPartnerOrder`(엔티티) | `suggestedDeliveryDate`/`quotedDeliveryDate`(Date) |
| `SpPcbPartnerOrderRequestDTO` | `suggestedDeliveryDate`(견적요청 입력) |
| `SpPcbPartnerOrderQuoteDTO` | `quotedDeliveryDate`(협력사 제출 입력) |
| `SpPcbPartnerOrderDTO` | `suggestedDeliveryDate`/`quotedDeliveryDate`(조회 출력) |
| `SpPcbPartnerOrderService.request` | 제시일을 **신규 배정행에 박제** + 재요청 시 **미회신(견적요청 상태) 기존 행에도 반영**(회신/선정행 보존) |
| `SpPcbPartnerOrderService.updateQuote` | **예상 배송일 필수 검증** + 협력사 회신 `quotedDeliveryDate` 저장 |
| `SpPcbPartnerOrderService.toDto` | 두 필드 매핑 — `findByItId`(선정화면)·`getDetail`(협력사화면) **공유** |

## 4. 프론트 (sp-smartbom-web)

- **견적요청 모달** `PartnerQuoteModal`: `showDeliveryDate` prop(PCB 전용) + `defaultDeliveryDate`(prefill) →
  `<input type=date>`. **화면 라벨은 "납기 요청일"**(관리자=요청, 협력사 회신은 "예상 배송일"). `@submit` 2번째 인자로 `suggestedDeliveryDate` emit(BOM은 prop 미지정 → null, 무영향).
- **협력사 제출** `PcbRfqDetail`: 예상 배송일 `<input type=date>` **필수**(`*`, 빈값 제출 차단).
  prefill = `quotedDeliveryDate ?? suggestedDeliveryDate`. 제시일·"발주 확정 기준" 고지.
- **선정 화면** `PcbReviewDetail`: 협력사 견적 현황에 **예상 배송일 컬럼** — 회신일(없으면 제시일) + `가장 빠름` 배지
  + 협력사가 요청일과 다르게 회신 시 **`변경됨` 배지** + `요청 YYYY-MM-DD → 회신 YYYY-MM-DD (±N일)` amber 칩
  + 지난 날짜 ⚠️취소선 + 미회신 표시. **관리자는 보기 전용**(수정 불가). 자동추천엔 미반영.
- **마스터딜러 RFQ 상세** `PcbRfqDetailMaster`: 하위 협력사 견적요청 모달에 `show-delivery-date` +
  `defaultDeliveryDate`(= 관리자가 MD에게 제시한 납기 요청일 `order.suggestedDeliveryDate` 상속, 없으면 오늘+7).
  `handleQuoteSubmit`이 `/request` 에 `suggestedDeliveryDate` 전달.
  **하위 협력사 비교·선정 테이블에 예상 배송일 컬럼** — 하위 회신일 + `가장 빠름`/`변경됨` 배지 + `요청→회신(±N일)` + 지난 날짜 ⚠️ + 미회신 표시(관리자 선정 화면과 동일 패턴).
- **기본 제시일 출처**: 고객 견적의 예상 배송일 `detail.eta`(= `it42`)를 날짜로 파싱해 모달 prefill,
  파싱 실패/없음이면 `오늘 + DEFAULT_LEAD_DAYS(7)` fallback (`PcbReviewDetail.defaultDeliveryDate` computed).

## 5. 후속 / 한계

- 발주 시 `quoted_delivery_date` → 발주서 `delivery_date` 기본값 승계(견적↔발주 일관).
- **MD 2단 중개 체인 (구현됨)**: 관리자→MD 요청 시 MD 행에 `suggested_delivery_date` 박제 →
  MD가 하위 요청 시 그 값을 **상속(하향 prefill)** → 하위 협력사 회신 → MD가 하위 선정 시
  `saveMasterDealerSelection` 이 선정 하위의 `quoted_delivery_date` 를 MD 행으로 **전달(상향 pass-through)** →
  관리자 선정 화면에서 MD 건의 예상 배송일/`변경됨` 표시. MD subs 비교 테이블에도 하위별 예상 배송일 컬럼 표시.
  **중계 버퍼(MD가 +N일 가산)는 후속**(마진과 동일 패턴).
- 직송 연계: [pcb-destination-shipping.md](./pcb-destination-shipping.md) 참조.
- `detail.eta`(it42) 형식이 날짜가 아니면 prefill은 fallback(오늘+7)으로 동작.
