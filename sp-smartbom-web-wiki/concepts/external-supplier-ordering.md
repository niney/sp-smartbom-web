---
concept: External Supplier Ordering Abstraction
last_compiled: 2026-06-27
topics_connected: [external-supplier-order, purchase-orders, services-api]
status: active
---

# External Supplier Ordering Abstraction

## Pattern

외부 공급사(Mouser·Digikey·UniKeyIC·Arrow)는 주문 API가 제각각이다 — Mouser는 Cart→Order 2단계 + `?apiKey=`, Digikey는 OAuth2, 그 외도 상이. 이 다양성을 **DB는 범용으로 두고 서비스만 추상화**하는 방식으로 흡수한다:

- **DB는 공급사 무관 범용** — 공급사 식별은 `POD.mb_no`(6253=Mouser 등)가 담당해 별도 provider 컬럼이 불필요하고, 주문 결과는 `external_order_no`/`external_order_status`/`external_synced_at`(접두사를 `mouser_`가 아니라 `external_`로 명명)에, 부품 식별자는 `selected_price.sku`에 담는다. 공급사별 POD 분리(UK)로 충돌도 없다.
- **서비스만 공급사별 구현** — `ExternalSupplierOrderService`(`supplierMbNo`/`preview`/`submit`) 인터페이스 + `Map<mb_no, 구현>` 레지스트리로 라우팅. 공급사별 API 차이는 구현 클래스(`MouserOrderSubService`)에 격리된다.
- **발주 흐름·POD 저장·sku 보충은 재사용** — `executeExternalOrder`(POD→sku 보충→preview/submit→external_* 저장)는 공급사 무관.

## Instances

- **2026-06-27** in [[../topics/external-supplier-order]]: Mouser(6253) 첫 구현. Cart/Order·부분배송(Rush)·미리보기→실주문. DB·발주흐름·인터페이스는 범용으로 설계, Mouser는 그 위 첫 구현체.
- (예정) Digikey(6035)/UniKeyIC(6036)/Arrow: 주문 API가 달라 구현 클래스 + 설정만 추가하면 DB·발주 흐름·POD 저장은 그대로 재사용.

## What This Means

새 공급사 추가 비용이 **"구현 클래스 1개 + 설정값"** 으로 최소화된다 — DB 스키마·발주 화면·POD 저장은 손대지 않는다. 이는 설계 시점에 컬럼/타입을 `mouser_*`가 아니라 `external_*`/`ExternalOrderLine`으로 명명하고, 공급사 식별을 이미 존재하던 `mb_no`에 위임한 판단의 결과다. "지금 1개만 쓰지만 범용 이름으로" 선택이 확장 청사진을 공짜로 확보한 사례.

[[master-dealer-intermediation]]의 `parent_mb_no` 라우팅과 동형(회원번호로 분기하는 패턴)이며, 발주 모델([[../topics/purchase-orders]] POD)과 API 클라이언트 컨벤션([[../topics/services-api]] WebClient/`authFetch`)을 재사용한다.

## Sources

- [[../topics/external-supplier-order]]
- [[../topics/purchase-orders]]
- [[../topics/services-api]]
