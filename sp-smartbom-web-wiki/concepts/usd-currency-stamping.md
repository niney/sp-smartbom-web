---
concept: USD 다중통화 박제 (원본 보존 + 환율 환산 박제)
last_compiled: 2026-06-19
topics_connected: [pcb-partner-order, master-dealer, services-api, pcb-review]
status: active
---

# USD 다중통화 박제 (원본 보존 + 환율 환산 박제)

## Pattern

PCB 협력사 중 해외 업체는 USD로 거래하고 고객·관리자는 KRW로 본다. 이 통화 분기를 **기존 KRW 단일
스키마를 깨지 않고** 얹기 위해 두 가지 결정이 맞물린다:

1. **통화 주체 = 협력사 멤버 속성** — `g5_member.mb_currency`('KRW' 기본 / 'USD'). 관리자가 외국 협력사를
   USD로 지정한다. 건별이 아니라 멤버별 플래그(국내 협력사도 공존).
2. **원본 보존 + KRW 환산 병기** — 기존 `price`/`order_price`(INT)는 **항상 KRW 환산가로 유지**(기존
   표시·전파 로직 무변경 목적)하고, 원본 통화·원본가·박제 환율을 **옆 컬럼에 추가**한다:
   - `sp_pcb_partner_order`: `currency` / `price_original`(DECIMAL15,2) / `exchange_rate`(DECIMAL10,2)
   - `sp_pcb_partner_order_document`: `order_currency` / `order_price_original` / `order_exchange_rate`

**환율 박제 타이밍이 핵심이다.** 협력사 견적 입력 시엔 USD 원본만 저장하고 환율은 박제하지 않는다.
관리자가 **선정/발주 시점**에 자동조회 환율을 확정·조정해 행에 박제하고, 그 순간 KRW 환산가가 고정된다.
[가격 계층](price-hierarchy.md)의 마진 박제와 같은 "입력은 원본, 확정은 박제" 철학을 통화 축에 적용한 것.

환율 자체는 백엔드 `ExchangeRateService` 추상화 뒤에 있다: `KoreaEximExchangeRateService`(@Primary,
한국수출입은행 AP01 USD tts·당일 캐시)가 실패/주말/공휴일/키 미설정이면 `ConfigExchangeRateService`
(`g5_shop_default.de_usd_exchange_rate`, 기본 1350, 관리자 수동)로 **fallback**한다.

## Instances

- **2026-06-18 협력사 견적·선정** in [pcb-partner-order](../topics/pcb-partner-order.md): `quote`는 USD 원본만
  저장(`price_original`/`currency`, `price`=KRW는 null), `select`는 `exchangeRate`를 받아 원가를 KRW 환산해
  `price`에 박제. `unselect`는 `price_original` 기준으로 견적완료 복귀 + 박제 원복.
- **2026-06-18 발주** in [pcb-partner-order](../topics/pcb-partner-order.md): 발주 생성이 USD 입력+환율을 받아
  `order_currency`/`order_price_original`/`order_exchange_rate`를 박제, `order_price`는 KRW 환산.
  `PcbOrderModal`의 `currency` prop으로 $·환율·환산 KRW를 표시.
- **2026-06-19 마스터딜러 통화 일치** in [master-dealer](../topics/master-dealer.md): MD-하위는 **통화 일치
  모델**(혼재 시 거부 가드). `saveMasterDealerSelection`이 하위 통화/원본을 승계하고 마진은 USD면
  `priceOriginal × factor`로 적용. 하위 통화 지정은 **관리자만**(MD는 표시만, 관리자 전용 `partnerCurrencies`
  API를 못 씀) — `SelectedSubPrep`의 `subCurrency`/`subPriceOriginal`로 MD 발주 화면이 통화를 인지한다.
- **2026-06-18 환율 인프라·설정 화면** in [services-api](../topics/services-api.md): `GET/POST /api/exchangeRate/usd`
  (GET=prefill 공통, POST=관리자 수동 override→Config 저장). `ExchangeRateSetting.vue`(`/pcb-exchange-rate`)에서
  기준 환율 관리. 협력사 통화는 `PartnerQuoteModal`의 `showCurrency`(배치조회+토글)로 지정.

## What This Means

- **비파괴 증분이 미러링을 싸게 만든다.** KRW 컬럼을 그대로 둔 덕에 고객측 전파(`applySellPrice`→
  g5_shop_item/cart/order)와 KRW 표시 로직이 USD 도입에 **무변경**으로 살아남았다. "BOM에 없는 축"을
  기존 코드를 안 깨고 얹는 방법 — [BOM→PCB 미러링](bom-pcb-mirroring.md)의 한 사례.
- **표시는 전 지점(목록까지) 통화 분기 필수.** 가격 표시를 통화 헬퍼(`orderPriceText`/`quotePriceText`/
  `partnerPriceText`)로 분기하지 않으면, **USD 견적은 선정 전 `price`(KRW)가 null이라 `formatPrice`가 '-'로
  값이 사라진다.** "추가"가 아니라 "표시 지점 전수 점검"으로 취급할 것.
- **추상화가 정책을 격리한다.** 환율원(Eximbank/Config)을 `ExchangeRateService` 뒤에 두어, API 장애·주말·
  키 미설정을 호출부가 몰라도 되게 했다. 1단계(Config)→2단계(Eximbank @Primary)로 무중단 교체된 것이 증거.
- **그누보드 UPDATE는 zero-date를 조심.** 통화 토글이 `g5_member`를 UPDATE하는 첫 경로라 `mb_open_date`
  (`0000-00-00`→null) NOT NULL 위반이 드러났고 `@DynamicUpdate`(변경 컬럼만 UPDATE)로 해결. 새 G5 엔티티
  쓰기 경로를 추가할 때마다 반복되는 함정.

## Sources

- [pcb-partner-order](../topics/pcb-partner-order.md)
- [master-dealer](../topics/master-dealer.md)
- [services-api](../topics/services-api.md)
- [pcb-review](../topics/pcb-review.md)
- [price-hierarchy](price-hierarchy.md) · [bom-pcb-mirroring](bom-pcb-mirroring.md) · [set-quantity-stamping](set-quantity-stamping.md)
