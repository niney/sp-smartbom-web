---
concept: 마스터딜러 중개 구조 (parent_mb_no 2단 중개)
last_compiled: 2026-06-20
topics_connected: [master-dealer, rfq, purchase-orders, shipment, pcb-partner-order]
status: active
---

# 마스터딜러 중개 구조 (parent_mb_no 2단 중개)

## Pattern

견적·발주·물류 세 영역이 **동일한 2단 중개 패턴**을 공유한다. 관리자 ↔ 협력사 1단 관계 사이에
마스터딜러를 끼워 **관리자 ↔ 마스터딜러 ↔ 하위 협력사**로 만들되, 새 테이블/계층을 만드는 대신
기존 협력사 문서(PED/POD)에 `parent_mb_no`(상위 주체) 한 컬럼을 더해 표현한다.

- `parent_mb_no = 0` → 관리자 직접(기존 동작, 센티넬).
- `parent_mb_no = 마스터딜러 mb_no` → 그 마스터딜러가 하위에 보낸 요청.

같은 패턴이 PEI/POI의 자기참조 FK(`selected_sub_*`)와 `margin_rate`로도 반복된다 — 마스터딜러가
하위 중 하나를 선정하고 마진을 얹어 상위에 회신하는 구조가 견적·발주에서 동형(同型)이다.

## Instances

- **2026-06 견적 계층** in [master-dealer](../topics/master-dealer.md)·[rfq](../topics/rfq.md):
  PED `parent_mb_no` + PEI `selected_sub`/`margin_rate`. 마스터딜러가 하위 비교표에서 선정 + 마진(%)을
  저장하면 회신가가 박제된다.
- **2026-06 발주 계층** in [purchase-orders](../topics/purchase-orders.md): POD `parent_mb_no` 동일 패턴.
  발주 준비 API가 견적 `selected_sub`를 기본값으로 끌어온다(POI 마진 컬럼은 마련만).
- **2026-06 물류 두 트랙** in [shipment](../topics/shipment.md): 마스터딜러가 `mb_no=나 OR
  parent_mb_no=나`로 두 트랙을 함께 조회하고, 발주서별로 ADMIN↔PARTNER 역할이 자동 전환된다.
  화면은 주문건(itId) 단위로 입고→출고를 묶는다.
- **2026-06-11 PCB — 발주·물류만 먼저** in [pcb-partner-order](../topics/pcb-partner-order.md): PCB 발주서
  (`sp_pcb_partner_order_document`)에 같은 0 센티넬·UK·격리 쿼리를 복제하되 **견적 계층은 일부러 미뤘다**
  — MD가 직접 견적가를 입력하고 수주건에서 하위를 골라 재발주했다(`selected_sub` 연동 없음).
- **2026-06-15 PCB — 견적 계층까지 채움** in [pcb-partner-order](../topics/pcb-partner-order.md)·[master-dealer](../topics/master-dealer.md):
  `sp_pcb_partner_order`에 `parent_mb_no`/`selected_sub_partner_order_id`/`margin_rate`를 추가해 견적도
  2단 중개로 정식화(MD 화면 `PcbRfqDetailMaster`, 회신가=하위×(1+마진) 박제). 발주는 견적 selected_sub를
  prep로 자동 고정. **패턴이 "전부 아니면 전무"가 아니라 층 단위로 점증 적용됨을 보여주는 사례** — 같은
  parent_mb_no 척추를 발주→물류→견적 순으로 한 층씩 깐 것. PCB는 flat 1행이라 BOM의 부품별 PEI 루프가
  없어 더 단순.
- **2026-06-15 EQ 대신 진행 — 다리로서의 MD** in [pcb-partner-order](../topics/pcb-partner-order.md): 견적
  1건=하위 1곳이므로 EQ/생산은 하위 발주서에서만 진행하고, 관리자 발주서는 그 상태를 미러한다. MD는
  생산자(하위)도 승인자(관리자)도 아닌 **다리**로서, 하위가 안 움직이면 `fallback`으로 대신 진행할 수 있되
  버튼이 보조 스타일로 약하게 표시된다. 2단 중개의 "양면성"이 진행 머신에서는 "다리+fallback"으로 나타난다.
- **2026-06-20 선적 그룹 leg = 같은 두-트랙 축** in [shipment](../topics/shipment.md)·[pcb-partner-order](../topics/pcb-partner-order.md):
  PCB 물류가 선적 그룹 모델로 가면서 그룹을 `(sender_mb_no, receiver_mb_no)` leg로 정의했는데, 이게
  기존 `parent_mb_no` 축과 정확히 일치한다 — 묶이는 발주서는 모두 `(mb_no=sender, parent_mb_no=receiver)`.
  그래서 MD의 두 트랙이 "출고 그룹(sender=나)" / "입고 그룹(receiver=나)"으로 자연히 갈리고, 그룹 목록 격리도
  발주 격리와 같은 모양(관리자=receiver0 / 협력사=sender본인 / MD=sender OR receiver)이다. **물류 단위가
  발주서에서 그룹으로 올라가도 중개 축은 그대로 재사용**됨을 보여주는 사례 — `forcedRole`도 발주서 단위가
  아니라 그룹 단위로 동일 규칙(`receiver===나`→ADMIN/`sender===나`→PARTNER) 적용. 단 입고→출고 소프트
  게이팅은 그룹이 여러 견적건을 가로질러 itId 기준이 모호해 현재 미적용.

## What This Means

- **격리 규칙이 곧 가시성 정책이다.** `parent_mb_no` 한 컬럼이 "관리자는 직접 건만, 마스터딜러는 두
  트랙"이라는 정책을 쿼리 한 줄로 표현한다. 새 화면/쿼리를 추가할 때 가장 먼저 "이 주체는 parent를 어떻게
  봐야 하는가"를 정해야 한다.
- **NULL을 피한 0 센티넬**은 레거시 MySQL의 UNIQUE-NULL 함정을 우회하면서 UK로 1직접요청을 보장하는
  의도적 선택이다. NULL로 되돌리면 협력사당 중복 직접요청이 새어든다.
- **마진은 박제된다.** 상위가 보는 가격과 하위가 보는 가격이 분리되어 저장되므로, 하위 단가가 나중에
  바뀌어도 이미 회신한 상위 가격은 변하지 않는다. 가격을 다루는 변경은 이 박제 흐름을 깨지 않아야 한다.
- **양면성은 역할 전환으로 구현된다.** 마스터딜러는 단일 역할이지만 발주서 트랙에 따라 협력사/관리자로
  행동한다([역할 기반 접근](role-based-access.md)의 `forcedRole`).

## Sources

- [master-dealer](../topics/master-dealer.md)
- [rfq](../topics/rfq.md)
- [purchase-orders](../topics/purchase-orders.md)
- [shipment](../topics/shipment.md)
- [pcb-partner-order](../topics/pcb-partner-order.md)
