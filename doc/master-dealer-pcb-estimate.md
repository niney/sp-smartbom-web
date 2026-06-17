# 마스터딜러 — PCB 견적(RFQ) 계층

BOM 견적 계층([master-dealer-estimate.md](./master-dealer-estimate.md))과 **같은 2단 중개**를 PCB 견적요청에 적용한 작업.
PCB는 BOM과 데이터 모델이 다르므로(아래 §1) 별도 문서로 둔다. 개요는 [master-dealer.md](./master-dealer.md).

> 배경: PCB는 발주서(`sp_pcb_partner_order_document`)·물류엔 마스터딜러 두 트랙이 이미 있었으나,
> 그 앞단인 **견적(RFQ)** 단계는 비어 있어 "관리자→마스터딜러→하위 협력사" 견적요청이 불가능했다. 그 공백을 메운다.

---

## 1. BOM과의 구조 차이 (왜 그대로 못 옮기나)

| | BOM 견적 | PCB 견적(RFQ) |
|---|---|---|
| 테이블 | `sp_partner_estimate_document` + `_item`(부품별) | `sp_pcb_partner_order` (**flat 1행 = it_id × 협력사, 단일 price**) |
| 선정/마진 | PEI별 `selected_sub`/`margin` | **행 1개에 단일 선정+마진** |
| 엔진 | InnoDB | **MyISAM(트랜잭션·FK 없음)** |

→ 부품별 루프가 없어 BOM `RfqDetailMaster` 대비 대폭 단순화된다. 가격 박제 정책은 동일:
**마스터딜러 회신가 = 하위 선정가 × (1 + 마진/100)** 를 `sp_pcb_partner_order.price` 에 저장.

---

## 2. DB 스키마 — `sp_pcb_partner_order`

마이그레이션: `samplepcb_xpse/.../db/migration/alter_sp_pcb_partner_order_masterdealer.sql` (수동 적용)

```sql
ALTER TABLE sp_pcb_partner_order
    ADD COLUMN parent_mb_no INT NOT NULL DEFAULT 0 AFTER partner_mb_no,
    ADD COLUMN selected_sub_partner_order_id BIGINT NULL AFTER price,
    ADD COLUMN margin_rate INT NULL AFTER selected_sub_partner_order_id;
ALTER TABLE sp_pcb_partner_order DROP INDEX uk_sp_pcb_partner_order_it_partner;
ALTER TABLE sp_pcb_partner_order
    ADD UNIQUE KEY uk_sp_pcb_partner_order_it_partner (it_id, partner_mb_no, parent_mb_no);
ALTER TABLE sp_pcb_partner_order ADD KEY idx_sp_pcb_po_parent (parent_mb_no);
```

| 컬럼 | 의미 |
|------|------|
| `parent_mb_no` | 0=관리자 직접요청, 그 외=마스터딜러 mb_no(하위 재요청). 발주서 패턴과 동일 센티넬 |
| `selected_sub_partner_order_id` | (마스터딜러 행 전용) 선정한 하위 협력사 견적행 id |
| `margin_rate` | (마스터딜러 행 전용) 마진율(%) |

- UK: `(it_id, partner_mb_no)` → `(it_id, partner_mb_no, parent_mb_no)`.
- 엔티티 `SpPcbPartnerOrder.java`에 3개 필드 + UK 갱신.
- 발주서 doc 서비스의 견적행 연결도 트랙 일치로 변경:
  `findByItIdAndPartnerMbNo` → `findByItIdAndPartnerMbNoAndParentMbNo(itId, mbNo, parentMbNo)`.

---

## 3. 백엔드 API — `SpPcbPartnerOrderResource` (`/api/spPcbPartnerOrders`)

| 메서드 | 경로 | 변경/신규 |
|--------|------|-----------|
| POST | `/request` | **확장** — 관리자=parent 0, 마스터딜러=parent 본인(`isMasterDealer`). diff를 같은 트랙(`findByItIdAndParentMbNo`)으로 격리. 마스터딜러는 자기 하위 협력사(`sp_master_dealer_partner`)에게만 요청 가능 검증 |
| GET | `/masterDealer/{id}/subs` | **신규** — 마스터딜러 자기 RFQ 행 기준, `parent_mb_no=나`인 하위 협력사 견적들(견적서 첨부 포함) |
| POST | `/masterDealer/{id}/select` | **신규** — `{subPartnerOrderId, marginRate}`. 자기 행 `price = round(sub.price × (1+margin/100))` 박제, `status='협력사 견적완료'`. null이면 선정 해제 |

- `isMasterDealer(mbNo)` = `g5_member.mb_1 == 'MASTER_DEALER'` (`G5MemberRepository.findById`), 발주서 리소스와 동일 헬퍼.
- 마스터딜러 선정은 **고객 판매가(g5_shop)를 건드리지 않음** — 그건 관리자가 마스터딜러를 최종 `select` 할 때 기존 `applySellPrice`가 처리.

### 격리 (`SpPcbPartnerOrderRepositoryImpl.buildSearchCondition`)
- `partnerMbNo != null`(협력사/마스터딜러) → `po.partnerMbNo = 나` (받은 요청만).
- else(관리자) → `po.parentMbNo = 0` (직접요청만, 마스터딜러 하위요청 제외).
- 관리자 그룹 뷰(`searchGrouped`)·검토 화면(`findByItId`)도 parent=0로 스코프.
- 관리자 `select`/`unselect`/`directSellPrice` 도 같은 트랙(`findByItIdAndParentMbNo`)으로 한정 → 마스터딜러 하위 행을 건드리지 않음.

---

## 4. 프론트엔드

| 파일 | 변경 |
|------|------|
| `src/components/bom/PartnerQuoteModal.vue` | prop `includeMasterDealers` — 후보에 `/api/masterDealerPartners/masterDealers` 합쳐 노출(마스터딜러 뱃지). `allowedMbNos`(하위 제한)와 병행 |
| `src/views/PcbReviewDetail.vue` | 관리자 PCB 견적요청 모달에 `include-master-dealers` → 마스터딜러 선택 가능 |
| `src/router/index.ts` | `pcb-rfq-history/:id` 역할 분기: MASTER_DEALER → `PcbRfqDetailMaster`, 그 외 → `PcbRfqDetail` |
| `src/views/PcbRfqDetailMaster.vue` | **신규** — 자기 요청+PCB스펙 로드, 하위 협력사 단일 비교표(선정 라디오/견적가/상태/메모/첨부), 마진+최종가, [하위 협력사 견적요청](`PartnerQuoteModal allowedMbNos=myPartners`)·[저장](`/masterDealer/{id}/select`) |

- `PcbRfqHistory.vue`는 변경 없음 — 마스터딜러는 협력사 플랫 목록(받은 요청)을 그대로 쓰고, 행 클릭 시 라우터가 자동으로 마스터딜러 상세로 분기.
- 복원: `/{id}/detail` 응답 `order.selectedSubPartnerOrderId`/`marginRate`로 라디오·마진 초기화.

---

## 5. End-to-End 흐름

```
관리자 → (PcbReviewDetail) 협력사 견적요청 모달에서 마스터딜러 선택
  → POST /request (parent=0) : sp_pcb_partner_order(partner=MD, parent=0)
마스터딜러 → PcbRfqHistory에서 받은 요청 클릭 → PcbRfqDetailMaster
  → [하위 협력사 견적요청] : POST /request (parent=MD) : 하위 행(partner=하위, parent=MD)
하위 협력사 → PcbRfqDetail에서 평소처럼 견적가 제출(/quote)
마스터딜러 → 하위 비교표에서 선정 + 마진 입력 → [저장] (/masterDealer/{id}/select)
  → MD 행 price = 하위 선정가 ×(1+마진), status='협력사 견적완료'
관리자 → PcbRfqHistory 그룹뷰에 MD 견적가(마진 포함) 노출 → 선정(/select) → 고객 판매가 반영
```

---

## 6. 발주 연계 (견적 선정 → 하위 발주)

견적에서 마스터딜러가 선정한 하위(`selected_sub_partner_order_id`)를 **발주 단계가 그대로 실행**하도록 연결한다.
발주 행위는 견적 화면이 아니라 **발주(수주) 내역 상세**(`PcbPurchaseOrderDetail`)에서 일어난다(관리자가 MD에게
발주해 MD의 수주가 생긴 뒤에만). BOM `getMasterDealerOrderPrep`(`/masterDealer/orderPrep/{itId}`)에 대응하되,
별도 엔드포인트 없이 **발주서 상세 응답에 prep를 동봉**한다.

### 백엔드 (`SpPcbPartnerOrderDocumentService.getDetail`)
- MD 수주건(`masterDealer && doc.mbNo==요청자`)일 때, 견적행(`partner=MD, parent=0`)의 `selected_sub_partner_order_id`
  → 선정 하위 견적행을 찾아 **prep**(`SpPcbPartnerOrderDocDetailDTO.SelectedSubPrep`)로 응답에 포함:
  `subPartnerOrderId / subMbNo / subCompanyName / subName / subPrice(하위 견적가)`.
- 발주 생성 API(`POST /api/spPcbPartnerOrderDocs`)는 기존 그대로(엔티티/마이그레이션 변경 없음).

### 프론트 (`src/views/PcbPurchaseOrderDetail.vue`)
- 기존 "하위 협력사 **재발주**(자유 드롭다운)" → "하위 협력사 **발주**"로 교체.
- 발주 대상 = **견적 선정 하위로 자동 고정**(드롭다운 재선택 아님), "견적 선정" 뱃지 + 하위 견적가 표시.
- 발주가 = 하위 견적가 **프리필**(수정 가능). **마진은 하위 발주가에 붙지 않음**(마진은 MD→관리자 회신가에만 박제).
- 예외: 선정과 다른 하위로 보내야 하면 [다른 하위로 변경]으로 드롭다운 노출(escape hatch). 견적 선정이 없으면 직접 선택 안내.

### 가격 정리
- MD → 관리자 회신가 = 하위 선정가 × (1+마진) — 견적에서 박제(§3).
- MD → 하위 발주가 = 하위 견적가(마진 X) — 발주에서 프리필·수정 가능.

---

### 발주 내역 목록 (마스터딜러 — 견적건 1행 병합)
마스터딜러 발주 내역은 한 견적건(it_id)에 수주(관리자→MD)·발주(MD→하위) 2행이 생기므로, 목록에서 **1행으로 병합**한다.
- 백엔드 `GET /api/spPcbPartnerOrderDocs/_searchGrouped`(MD 전용) — it_id 그룹 페이징, `SpPcbPartnerOrderDocGroupDTO`(`inbound`=수주 / `outbound`=발주). RepositoryImpl `findGroupedItIds`/`countGroupedItIds`.
- 프론트 `PcbPurchaseOrderHistory`: MD면 그룹 호출 → 1행에 **거래처 중개체인(SamplePCB→나→하위) / 수주가→발주가(+마진) / 단일 상태(미러) / 선적**, 클릭 시 **수주(허브) 상세**. 관리자·협력사는 기존 플랫 목록 유지.

## 7. EQ 승인 / 생산 단일화 (마스터딜러 경유)

관리자→MD 발주서(A)와 MD→하위 발주서(B)는 같은 견적건이지만, EQ/생산은 **하위 발주서 B 하나에서만** 진행한다(견적 1건=하위 1곳).
- **생산**(EQ올림·생산시작·완료) = 하위(B.mb_no) **+ MD(B.parent) fallback** / **EQ 승인·반려 = 관리자만** / MD = 다리
- A(경유 발주서)는 자체 EQ 없음 — B 상태를 **미러**하고 "마스터딜러 경유" 배지 표시
- 관리자는 A 상세에서 **B의 EQ 패널**로 승인(서버가 `eqDocId`/`myEqRole` 위임 계산)

**백엔드** (`SpPcbPartnerOrderDocumentService`):
- `isOrderer` = 루트 관리자만(요청자 null). `isReceiver` = `mb_no` 또는 `parent_mb_no`(MD fallback).
- `doTransition`/`revert`: 경유 발주서(`parent=0 && isMasterDealer(mb)`)는 EQ 차단; 하위 전이 후 `mirrorToParent`로 A.status 갱신.
- `getDetail`: 경유면 하위 B의 `eqDocId`/`eqFiles`/`eqHistory` 위임 + `viaMasterDealer` + `myEqRole`(eqDoc 기준) + `eqFallback`(MD가 parent-fallback 생산자일 때 true).
- `myTurnCount`: 관리자=EQ승인요청(미러 포함), 협력사=생산, 마스터딜러=0(다리).

**프론트**:
- `PcbPurchaseOrderDetail`: EQ 패널 `:doc-id="eqDocId"` `:my-role="myEqRole"`(서버값) `:fallback="eqFallback"`, 경유+하위 미발주면 안내, "마스터딜러 경유" 배지.
- `PcbEqPanel`: `fallback`이면 생산/EQ 액션을 **"하위 협력사 차례 + 마스터딜러가 대신 진행(보조 버튼)"** 으로 약하게 표시(강행 가능). `EQ_ROLE_LABEL.ORDERER`='관리자'(승인 대기 문구 정확화).
- `PcbPurchaseOrderHistory`: `eqRoleOf` — 관리자=ORDERER, 협력사=RECEIVER, 마스터딜러=null(⚡내차례 미표시).

DB 변경 없음(기존 `status`/eq 필드 재사용).

## 8. 운영 주의
- 마이그레이션 `alter_sp_pcb_partner_order_masterdealer.sql` **수동 적용 필수**(엔티티가 새 컬럼 참조 — 미적용 시 부팅/쿼리 실패).
- 마스터딜러 회원은 `g5_member.mb_1='MASTER_DEALER'`.
- 백엔드 코드 변경 후 **재시작**.
- 발주 단계 POI(BOM)·PCB 발주서 자체의 하위 재선정 UI는 없음 — PCB는 위 §6처럼 **견적 선정을 발주로 그대로 실행**하는 방식.
