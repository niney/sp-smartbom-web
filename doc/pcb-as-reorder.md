# PCB A/S 재발주 — 완료 건 재생산(회차 발주)

물류/선적까지 끝난 PCB 발주를 **재생산(재발주)** 하는 A/S 흐름을 도입한다. 두 사유 —
**(a) 관리자(한국 담당자) 실수**로 잘못된 파일/정보를 보냄, **(b) 협력사 제품 불량** — 를
유형으로 구분해 **접수**하고, 관리자 → 마스터딜러(중계) → 협력사로 전달해 협력사가
**[재생산]/[재생산 불가]** 를 회신한다. 재생산 확정 시 기존 PCB 발주·물류 파이프라인을
그대로 한 번 더 태운다. 견적/발주 구조는 [master-dealer-pcb-estimate.md](./master-dealer-pcb-estimate.md),
물류는 [shipment-group.md](./shipment-group.md)·[pcb-destination-shipping.md](./pcb-destination-shipping.md) 참조.

> 상태: **백엔드 + 프론트 1차 구현 완료**(`gradlew compileJava` · `vue-tsc` 통과). 사용자 결정 4건 반영 —
> ① 회차(round) 모델 ② 같은 협력사 재생산 ③ 가격 기본 재사용 + 필요 시 수동 재견적 ④ EQ 발주접수부터 전체 재진행.
> 구현 현황·잔여는 §9 참조. **마이그레이션 5개 수동 적용 + 백엔드 재시작 필요.**

## 1. 핵심 모델 — "회차(reorder_round)" + 얇은 A/S 케이스 헤더

PCB는 견적건 식별이 **`it_id`(= `g5_shop_item`, 고객 카트 1건)** 이고, 판매가/주문서
(`it_price`/`it_24`/`ct_price`/`g5_shop_order`)가 `it_id` 단위 **단일 진실**로 전파된다.
또 발주항목(POI) 테이블이 없어 **발주서 1건 = 거래 1건 = 주문 1건**이다. 따라서:

- **`it_id`(원본 견적/카트/판매가)는 절대 복제하지 않고 동결**한다. A/S는 고객 신규 구매가 아니다.
- 재발주는 **발주 레이어 이하에만 `reorder_round`(회차)** 를 부여한다. 원주문 = `0`, A/S 1차 = `1`, 2차 = `2`…
- 같은 견적·같은 협력사·같은 트랙에 **회차별 발주서가 공존**하도록 UNIQUE 키에 `reorder_round`를 편입한다.
- 접수 유형/사유/참고파일/회신상태는 **별도 헤더 테이블 `sp_pcb_as_case`** 에 담는다(발주서 status는
  `it_24`·레거시 PHP와 '견적완료' 문자열을 공유하므로 오염 금지).
- 기존 인프라(`parent_mb_no` 트랙·EQ 워크플로·마진 박제·선적 그룹·직송 목적지)는 **`reorder_round` 차원 하나만 더해 그대로 재사용**한다.

| 데이터 | 재발주 시 처리 | 근거 |
|--------|----------------|------|
| `sp_estimate_document` / `it_id` / 카트·판매가 | **참조(동결)** | it_id UK 1:1 + FK CASCADE. 복제 시 판매가/정산/카트 분기 |
| `sp_pcb_partner_order`(견적행) | **참조**(round=0 선정가 prefill). 수동 재견적 시에만 round=N 행 INSERT | 가격 기본 재사용 |
| 발주항목(POI) | **해당 없음** | PCB는 발주서=항목 1건 |
| `sp_pcb_partner_order_document`(발주서) | **신규**(`reorder_round=N`) | 회차별 독립 발주서 + 독립 EQ |
| `sp_shipment_group` / `sp_shipment` / 인보이스 | **신규**(새 그룹 강제) | 완료 그룹에 붙이면 status 완료→진행중 회귀 |
| **`sp_pcb_as_case`**(신규 헤더) | **신규** | 유형/사유/파일/회신을 `it_id`+`round`로 묶음 |

## 2. 회차(reorder_round) 채번과 UK 확장

- `reorder_round INT NOT NULL DEFAULT 0`. 센티넬 `0`=원주문(기존 데이터 백필 불필요, 자동 0).
- 채번: 한 `it_id`에 대해 **A/S 케이스가 회차를 선점**한다 — `nextRound = (SELECT MAX(reorder_round) FROM sp_pcb_as_case WHERE it_id=?) + 1`.
  케이스 1건 = 회차 1개. 그 회차로 만들어지는 발주서 A/B는 **같은 round를 공유**한다.
- MD 2단: 관리자→MD 발주서 **A**(`parent_mb_no=0`)와 MD→하위 발주서 **B**(`parent_mb_no=MD`)가
  **동일 `it_id` + 동일 `reorder_round`** 로 짝지어진다. 짝짓기 쿼리(`mirrorToParent`/`getDetail`/`searchGrouped`)에
  `reorder_round`를 AND 조건으로 추가하면 격리·미러가 그대로 유지된다.
- 발주서 `create()` 분기: **신규 회차 발주 = 다음 round로 항상 INSERT**, 같은 회차 내 수정만 upsert.
  새 round 발주서는 `status='발주접수'`, `eq_history_json` **비움** → 독립 EQ 라이프사이클(테이블 분리 불필요).

## 3. A/S 케이스 — 접수/중계/회신 (`sp_pcb_as_case`)

발주서 status와 **독립된** 얇은 헤더. 작성→전송→중계→회신만 여기서 돌고, 재생산 확정이 발주서 생성의 트리거다.

- **상태머신(2단계 진입)**: `작성`(관리자 초안, 저장만·관리자만) → **[접수 요청]** → `접수`(전송됨, MD/협력사 노출, 회신 대기)
  → `재생산가능` | `재생산불가`(협력사 회신) → `재발주진행`(관리자 [재발주 진행]).
  - **회차(`reorder_round`)는 NULL로 시작**하고 **[재발주 진행] 시점에 부여**(미전송 초안이 회차를 점유하지 않게). `reorder_round NULL` 허용(UK는 진행된 건만 회차 유일).
- **참고파일**: `sp_file(ref_type='pcb_as_case', ref_id=case.id)` — 관리자 첨부(정정 파일/불량 사진/설명) + 협력사 회신 첨부.
- **유형(`case_type`)**: `'관리자실수'` | `'제품불량'`. 정산(과실 귀속)은 이 값만 박제.
- **비용(`charge_type`)**: `'유상'` | `'무상'`. 등록 시 유형별 기본값(**관리자실수=유상 / 제품불량=무상**, 관리자 변경 가능)을 채우고,
  협력사가 접수 회신에서 이 유상/무상을 **승인(재생산가능) / 반려(재생산불가)** 한다. 승인된 건만 [재발주 진행] 가능(상태 가드).
- **트랙(`parent_mb_no`)**: `0`=직거래(관리자↔협력사), `MD mb_no`=MD 경유. 기존 발주 트랙과 동일 의미.

### 역할별 격리 (기존 발주서 격리 패턴 + 초안 숨김)

| 역할 | 보이는 케이스 | 행동 |
|------|---------------|------|
| 관리자(`mb_level=10`) | 전체(`작성` 초안 포함) | 주문자 검색 → [A/S 등록](작성) → [접수 요청](전송). `재생산가능` 회신 시 [재발주 진행]. 초안 [삭제] |
| 마스터딜러(`MASTER_DEALER`) | `parent_mb_no=나` **AND status≠작성** | **승인 없이 중계/뷰어**(읽기전용 패스스루) |
| 협력사(파트너) | `target_mb_no=나` **AND status≠작성** | [재생산 가능]/[재생산 불가] + 사유 회신 |

- 직거래(관리자↔파트너)는 `parent_mb_no=0` 트랙으로 MD 없이 같은 화면 재사용.
- 진입 동선: **완료 내역**(§6) 또는 발주 상세에서 `[A/S 접수]` → 해당 `it_id`의 다음 round를 자동 부여한 케이스 생성.

## 4. 데이터 (마이그레이션)

모두 **수동 적용 + 백엔드 재시작**, **백필 없음**(MyISAM, charset 기존 테이블과 동일).

```sql
-- alter_sp_pcb_pod_reorder_round.sql   (발주서)
ALTER TABLE sp_pcb_partner_order_document
  ADD COLUMN reorder_round INT NOT NULL DEFAULT 0 AFTER parent_mb_no;   -- 0=원주문, 1..=A/S 회차
ALTER TABLE sp_pcb_partner_order_document
  DROP INDEX uk_sp_pcb_pod,
  ADD UNIQUE KEY uk_sp_pcb_pod (it_id, mb_no, parent_mb_no, reorder_round);

-- alter_sp_pcb_partner_order_reorder_round.sql   (견적행 — 수동 재견적 지원용)
ALTER TABLE sp_pcb_partner_order
  ADD COLUMN reorder_round INT NOT NULL DEFAULT 0 AFTER parent_mb_no;
ALTER TABLE sp_pcb_partner_order
  DROP INDEX uk_sp_pcb_partner_order_it_partner,
  ADD UNIQUE KEY uk_sp_pcb_partner_order_it_partner (it_id, partner_mb_no, parent_mb_no, reorder_round);

-- create_sp_pcb_as_case.sql   (A/S 접수 헤더)
CREATE TABLE sp_pcb_as_case (
  id            BIGINT NOT NULL AUTO_INCREMENT,
  it_id         VARCHAR(20) NOT NULL,                  -- 견적건(g5_shop_item), POD 와 동일 타입
  reorder_round INT NOT NULL,                          -- 이 케이스가 선점한 회차(1..)
  case_type     VARCHAR(20)  NOT NULL,                 -- '관리자실수' | '제품불량'
  description   TEXT         NULL,                      -- 사유/설명
  status        VARCHAR(20)  NOT NULL DEFAULT '접수',  -- 접수 → 재생산가능|재생산불가 → 재발주진행
  target_mb_no  INT          NOT NULL,                 -- 재생산 협력사(회신 주체)
  parent_mb_no  INT          NOT NULL DEFAULT 0,       -- 트랙: 0=직거래, MD mb_no=경유
  reply_reason  TEXT         NULL,                      -- 협력사 회신 사유
  created_mb_no INT          NULL,                      -- 접수 작성자(관리자)
  write_date    DATETIME     NOT NULL,
  modify_date   DATETIME     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_sp_pcb_as_case (it_id, reorder_round),  -- 견적건당 회차 1개 = 케이스 1건
  KEY idx_as_case_target (target_mb_no),
  KEY idx_as_case_parent (parent_mb_no)
) ENGINE=MyISAM;

-- alter_sp_shipment_group_reorder_round.sql   (선적 그룹 — 회차별 그룹 분리)
ALTER TABLE sp_shipment_group
  ADD COLUMN reorder_round INT NOT NULL DEFAULT 0 AFTER order_type;     -- createGroup 시 박제

-- alter_sp_shipment_completed_at.sql   (완료 내역 메뉴용)
ALTER TABLE sp_shipment
  ADD COLUMN completed_at DATETIME NULL AFTER status;                   -- 완료/배송완료 시점 박제
```

## 5. 백엔드 (samplepcb_xpse)

| 위치 | 변경 |
|------|------|
| `SpPcbPartnerOrderDocument`(엔티티) | `reorderRound`(int, DEFAULT 0). UK 재정의 반영 |
| `SpPcbPartnerOrder`(엔티티) | `reorderRound`(int, DEFAULT 0). UK 재정의 반영 |
| `SpPcbPartnerOrderDocumentService.create` | **회차 분기**: 신규 A/S 발주=다음 round INSERT, 회차 내 수정만 upsert. `status='발주접수'`+`eq_history_json` 초기화. destination/통화/환율/`delivery_date`는 round=0(또는 직전 회차)에서 **prefill, 수정 가능**. **g5_shop 전파(it_price/it_24/ct_price/od_*)는 round=0 전용 — round>0은 절대 전파 금지** |
| `...DocumentService.getDetail`/`mirrorToParent`/`searchGrouped`/`findByItIdAndMbNoAndParentMbNo` 등 **단건 가정 쿼리 전수** | `reorder_round`를 AND 조건/키에 추가. `byItId`·`countMyTurn`·`countMdSubOrderTurn`은 회차 단위로 재정의 |
| `SpPcbPartnerOrderService.request`/`select`/`saveMasterDealerSelection` | **수동 재견적 경로**에서만 round=N 견적행 INSERT(1차 복사 후 수정). 기본 경로는 round=0 견적행 prefill 재사용. 선정·마진·환율 박제는 회차마다 새로 |
| `SpPcbAsCase`(엔티티/리포/서비스/리소스/DTO) — **신규** | 접수 생성, 협력사 회신(`as-case/{id}/accept`·`as-case/{id}/reject`, 기존 `eq-reject`와 **별도**), 역할별 격리 목록(`target_mb_no=나` / `parent_mb_no=나` / 관리자 전체), `재발주진행` 전이 + 다음 round 채번 |
| `SpShipmentGroupService.createGroup`/`addOrders` | 묶음 검증에 **같은 `reorder_round`** 추가(회차 다르면 새 그룹 강제). 그룹에 `reorder_round` 박제 |
| `SpShipmentService.saveShipmentProgress` | 상태가 `완료`/`배송완료`로 전이될 때 `completed_at` 박제(완료 내역 정렬/필터 근거) |

## 6. 프론트 (sp-smartbom-web) — 상위(큰) 메뉴 2종

`BOM` / `PCB` 의 PCB 모드 사이드바에 **상위 메뉴 2개**(하위 없음): `PCB A/S`(`/pcb-as`) · `완료 내역`(`/pcb-completed`) 순서.
(`SideNav.vue` 의 menuItems 필터를 "하위 없는 상위메뉴는 역할 허용 시 노출"로 보정.)

견적건 표시는 **PCB 발주 내역과 동일**: `Q{it_id}` + 파일 링크(`resolveFileName`, `${samplepcbUrl}${file}`).
A/S 현황·주문자 검색 결과 테이블에 **주문자(고객명)·주문날짜(`ct_time`) 컬럼**. 화면 제목은 `PCB A/S`(‘재발주’ 명칭 제거).
백엔드 `SpPcbAsCaseDTO`에 `customerName`/`orderDate` 추가(enrich: 카트 member.mb_name / ct_time).

### ① `PCB A/S` (`/pcb-as`) — 역할 분기 단일 컴포넌트
- **관리자**: 상단 **주문자(고객명) 검색** → 발주된 견적건(완료/미완료 배지) → [A/S 등록](생산 협력사 자동/선택 + 유형/설명/첨부) = 초안 '작성'.
  하단 A/S 현황: `작성` 건 [접수 요청](전송)·[삭제], `재생산가능` 건 [재발주 진행].
- **MD**: 본인 트랙(`parent=나`, `작성` 제외) 중계 뷰어(읽기전용).
- **협력사**: 받은(`target=나`, `작성` 제외) 케이스에 [재생산 가능]/[재생산 불가] + 사유 회신.

### ② `완료 내역` (`/pcb-completed`) — 열람 전용
- 완료 견적건(생산 협력사 leaf 단위) 리스트. 완료 식별: 발주서에 배정된 선적 status `완료`/`배송완료`. 역할별 격리(백엔드 `/completed`).
- `reorder_round` 표기로 원주문/회차 구분. **A/S 접수 버튼 없음**(접수는 PCB A/S의 주문자 검색에서).

### 공통
- ⚠️ 용어: 코드 전체에서 `재발주(reorder)`는 이미 **MD 하위 협력사 재발주(`parent_mb_no`)** 로 점유됨 → 신규 기능은 **`A/S` / `reorder_round` / `회차`** 로 구분.
- 명칭: 초안='작성', 전송 동작=[접수 요청], 협력사 노출 상태='접수'. 등록 동작=[A/S 등록].

## 7. 함정 / 가드 (구현 전 필독)

- **g5_shop 단일 진실 오염**: `it_id` 비복제라도 round>0 발주가/판매가를 `it_price`/`it_24`/`ct_price`/`od_*`에
  다시 전파하면 1차 주문서가 덮어써진다. **전파는 round=0 전용**으로 코드에서 차단.
- **단건 가정 쿼리 전수 점검**: `findByItId*`/`byItId`/`getByItId`/`countMdSubOrderTurn` 등 `it_id` 단건 Optional 가정이
  round 도입 후 다행을 반환 → `orElseGet`/single 호출부가 깨진다. round AND 없이 컬럼만 추가 금지.
- **MD 미러 모호화**: A/B가 회차별 여럿이면 `mirrorToParent`/`searchGrouped`가 어느 회차를 미러/병합할지 헷갈림 →
  **모든 짝짓기 쿼리에 `reorder_round` AND 강제**.
- **완료 그룹 회귀**: 재발주분을 기존 완료 그룹에 붙이면 deriveStatus가 완료→진행중 회귀 → **새 그룹 강제** 규칙 필수.
- **회차 채번 경합(MyISAM 무롤백)**: `MAX(round)+1` 동시 호출 시 중복 회차 가능 → 케이스 생성 직렬화 또는 UK 위반 채번 재시도. 다단계 쓰기는 멱등·leaf-first.
- **선정/입금 잠금 공존**: 1차가 입금완료/선정 잠금(`SpPcbPartnerOrderService:721`)이어도 round>0은 신규 진행 가능해야 함 →
  잠금 체크가 `it_id` 단위로 round>0을 막지 않도록 회차 인지.
- **delivery_date stale**: 견적행 `quoted_delivery_date` 재사용 시 1차 회신일이 그대로 남음 → 새 round는 재입력/재프리필.
- **EQ-reject 이름 혼동**: 협력사 `재생산불가`는 EQ 워크플로의 `eq-reject`('EQ 반려')와 의미가 다름 → **별도 엔드포인트/상수**.

## 8. 후속 / 범위 밖

- **금액 정산**(관리자/협력사 과실 귀속에 따른 비용 처리): `case_type`만 박제, 정산 로직은 범위 밖.
- **역물류(반품/회수)**: 불량품 회수 선적은 미설계(현 물류는 정방향만). 필요 시 별도.
- `completed_at` 백필: 기존 완료 건은 NULL → 완료 내역에서 `delivered_at`/`history_json` fallback 또는 미표시.
- MD가 중계 기간을 더해 회차 납기를 조정하는 UI는 후속([pcb-delivery-date.md](./pcb-delivery-date.md) §5와 동일 한계).

## 9. 구현 현황

### ✅ 백엔드 완료 (samplepcb_xpse, `gradlew compileJava` 통과)
- **마이그레이션 5개**(수동 적용 필요): `alter_sp_pcb_pod_reorder_round.sql`, `alter_sp_pcb_partner_order_reorder_round.sql`,
  `create_sp_pcb_as_case.sql`, `alter_sp_shipment_group_reorder_round.sql`, `alter_sp_shipment_completed_at.sql`.
- **엔티티 `reorderRound`**: `SpPcbPartnerOrderDocument`·`SpPcbPartnerOrder`·`SpShipmentGroup`(UK 매핑 갱신), `SpShipment.completedAt`.
- **A/S 도메인 신규**: `SpPcbAsCase`(`reorder_round` NULL 허용)·리포·서비스·리소스 + DTO. 엔드포인트 `/api/spPcbAsCases`:
  `POST`(등록=초안 '작성', 관리자) · `GET`(역할별 목록, MD/협력사는 '작성' 제외) · `GET /{id}`(상세) ·
  **`PUT /{id}`(초안 수정=유형/설명/협력사/첨부, '작성'만, 관리자)** ·
  **`POST /{id}/submit`(접수 요청=작성→접수, 관리자)** · `DELETE /{id}`(초안 삭제, 관리자) ·
  `POST /{id}/accept`·`/{id}/reject`(협력사 회신) · `POST /{id}/proceed`(재발주 진행=회차 부여+발주서 생성, 관리자) ·
  `GET /completed`(완료 견적건) · `GET /candidates/{itId}`(생산 협력사).
- **회차 인지(데이터 정합성)**: `create()` 회차 업서트(`SpPcbPartnerOrderDocCreateDTO.reorderRound`) + 목적지 상속 회차 한정,
  `mirrorToParent`·`getDetail`(하위/EQ 위임)·`delete`·`countMdSubOrderTurn` 모두 같은 회차로 한정. `proceed`가 원주문 복사로 회차 발주서 생성(`copyForReorder`, EQ/선적/송금 초기화).
- **선적 회차 묶음**: `createGroup`/`addOrders` 같은 회차만 허용 + `sp_shipment_group.reorder_round` 박제, `saveShipmentProgress` 완료 시 `completed_at` 박제.
- **g5_shop 전파 가드**: 설계상 자동 충족 — 전파는 견적 선정(`SpPcbPartnerOrderService.select`)에서만 일어나고, 재발주는 선정을 재실행하지 않고 POD를 복사하므로 round>0가 전파를 탈 경로가 없음.

### ✅ 프론트 완료 (sp-smartbom-web, `vue-tsc` 통과)
- **진입 방식(확정)**: A/S 접수는 **PCB A/S 화면의 '주문자(고객명) 검색'에서 출발**. `g5ShopCarts/_search?field=mbName` 재사용(신규 검색 백엔드 없음),
  발주된 건(`orderDocCount>0`)만 노출 + **완료/미완료 배지**(`/completed` 집합과 대조). [A/S 등록] 시 `candidates/{itId}`로 생산 협력사 자동(1곳 잠금/여러 곳 선택).
- **2단계 진입**: [A/S 등록]=초안 '작성'(관리자만) → [접수 요청]=`submit`(작성→접수, MD/협력사 노출) → 협력사 회신 → [재발주 진행].
- **서비스 클라이언트** `src/services/asCaseService.ts` — 목록/상세/완료목록/후보/주문자검색(`searchOrdersByCustomer`)/등록/접수요청(`submitAsCase`)/삭제(`deleteAsCase`)/회신/진행.
- **등록/수정 모달** `src/components/pcb/PcbAsCreateModal.vue` — 생산 협력사 후보(candidates) 자동/선택 + 유형/설명/첨부. `editId`/`initial` 있으면 수정 모드(updateAsCase, 첨부 keep+추가/삭제), 없으면 신규(status='작성'). 항상 마운트(open 워치 prefill 보장).
- **초안 수정**: '작성' 케이스 행/상세에 [수정] → 모달 prefill(유형/비용/설명/협력사/기존 첨부). 첨부는 보낸 목록으로 전체 교체(삭제 반영).
- **유상/무상(charge_type)**: 등록/수정 모달에 비용 라디오(유형 선택 시 기본값 자동: 관리자실수=유상/제품불량=무상, 관리자 변경 가능). A/S 현황·상세에 `비용` 표시,
  협력사 회신 모달에 관리자 제시 비용을 노출해 승인(재생산가능)/반려(재생산불가). 백엔드 `charge_type` 컬럼·DTO·`resolveCharge` 기본값.
  - `charge_type` 은 **`create_sp_pcb_as_case.sql` 정본 CREATE 에 포함**(별도 charge_type alter 제거). 이 CREATE 가 as_case 최신 스키마 정본 — `reorder_round INT NULL`·`status DEFAULT '작성'`·`charge_type`·UK `(it_id, reorder_round)` 모두 반영.
- **화면** `src/views/PcbAsCase.vue`(역할 분기): 관리자=주문자 검색+등록+[접수 요청]+[삭제]+[재발주 진행], 협력사=회신, MD=뷰어. 상세 모달.
- **화면** `src/views/PcbCompleted.vue` — **열람 전용** 완료 견적건 리스트(A/S 접수 버튼 없음).
- **메뉴/라우터**: `SideNav` **`완료 내역`·`PCB A/S` 를 상위(큰) 메뉴로** 승격(`A/S 관리` 그룹 해체, 하위없는 상위메뉴 허용하도록 필터 보정). 라우터 `/pcb-as`·`/pcb-completed`.
- **MD 회차 하위 발주 연계**: `PcbPurchaseOrderDetail.submitReorder`가 A 수주건 `reorderRound`를 하위 발주(B)에 전달. `PcbPartnerOrderDoc.reorderRound` 타입.
- **모달 다크모드 가독성**: A/S 팝업 패널에 기본 텍스트색(`text-gray-900 dark:text-gray-100`).

### ⚠️ 마이그레이션 변경 주의
- `create_sp_pcb_as_case.sql` 을 **수정**함: `reorder_round` **NULL 허용**, `status` 기본값 **'작성'**.
  - 아직 미적용이면 그대로 적용. **이미 적용했다면** `ALTER TABLE sp_pcb_as_case MODIFY reorder_round INT NULL, ALTER COLUMN status SET DEFAULT '작성';` 필요.

### ⏳ 잔여 (폴리시·후속)
- **재발주현황**: round>0 발주는 기존 `PcbPurchaseOrderHistory`/물류에 회차 구분 없이 섞여 표시 → 회차 배지 + `reorder_round>0` 필터(`SpPcbPartnerOrderDocDTO.reorderRound` 내려옴).
- **여러 생산 협력사(분할 발주)**: 등록 모달이 후보 중 선택 지원(자동 1곳/다중 선택). 분할건 다중 A/S는 회차별 동작 확인 필요.
- **백엔드 표시 정제**: `searchGrouped` it_id 단위 그룹이라 회차 합쳐짐(런타임 안전, 표시만). `sp_shipment_group.reorderRound` 그룹 DTO 노출.
- 수동 재견적 UI(round>0 견적행 INSERT).
