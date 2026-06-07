# 마스터딜러 — DB 스키마 변경 전수

마스터딜러 구조를 위한 DB 변경(신규 테이블 + 기존 테이블 컬럼/제약). 마이그레이션 SQL은
`samplepcb_xpse/src/main/resources/db/migration/`에 있으며 **수동 적용**한다(Flyway/Liquibase 미사용, 버전 prefix 없음).

## 1. 신규 테이블 — `sp_master_dealer_partner`

마스터딜러 ↔ 하위 협력사 소속 매핑. (SQL: `create_sp_master_dealer_partner.sql`)

```sql
CREATE TABLE sp_master_dealer_partner (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    master_dealer_mb_no INT NOT NULL,
    partner_mb_no INT NOT NULL,
    write_date DATETIME NOT NULL,
    CONSTRAINT uk_sp_master_dealer_partner UNIQUE (master_dealer_mb_no, partner_mb_no),
    CONSTRAINT fk_mdp_master_dealer FOREIGN KEY (master_dealer_mb_no) REFERENCES g5_member(mb_no),
    CONSTRAINT fk_mdp_partner FOREIGN KEY (partner_mb_no) REFERENCES g5_member(mb_no),
    INDEX idx_mdp_partner (partner_mb_no)
);
```

| 컬럼 | 타입 | 의미 |
|------|------|------|
| `id` | BIGINT PK | 매핑 ID |
| `master_dealer_mb_no` | INT NOT NULL | 마스터딜러 `g5_member.mb_no` |
| `partner_mb_no` | INT NOT NULL | 하위 협력사 `g5_member.mb_no` |
| `write_date` | DATETIME NOT NULL | 등록일 |

- UK `(master_dealer_mb_no, partner_mb_no)` — 동일 (딜러, 협력사) 중복 방지.
- `idx_mdp_partner` — 협력사 → 소속 마스터딜러 역조회용.
- 스키마는 N:N을 허용(협력사가 여러 마스터딜러 소속으로 확장 가능). 현재 요구는 1소속.
- 엔티티: `domain/entity/SpMasterDealerPartner.java` (필드 `id`/`masterDealerMbNo`/`partnerMbNo`/`writeDate`).

## 2. 견적 계층 — `sp_partner_estimate_document` / `_item`

SQL: `alter_sp_partner_estimate_masterdealer.sql`

### 2.1 PED — `parent_mb_no` 추가 + UK 재정의

```sql
ALTER TABLE sp_partner_estimate_document
    ADD COLUMN parent_mb_no INT NOT NULL DEFAULT 0 AFTER mb_no;
ALTER TABLE sp_partner_estimate_document
    DROP INDEX uk_sp_partner_estimate_doc;
ALTER TABLE sp_partner_estimate_document
    ADD CONSTRAINT uk_sp_partner_estimate_doc UNIQUE (estimate_document_id, mb_no, parent_mb_no);
```

| 컬럼 | 타입 | 의미 |
|------|------|------|
| `parent_mb_no` | INT NOT NULL DEFAULT 0 | 상위 주체. `0`=관리자 직접, 그 외=마스터딜러 mb_no |

- UK: `(estimate_document_id, mb_no)` → `(estimate_document_id, mb_no, parent_mb_no)`.
- `NOT NULL DEFAULT 0` — 기존 행은 모두 관리자 직접요청이므로 0으로 채워짐. NULL 대신 0 센티넬(MySQL UNIQUE의 NULL 중복 허용 회피).
- 엔티티: `SpPartnerEstimateDocument.java` — `@Column(name="parent_mb_no", nullable=false) int parentMbNo`, `@Table` uniqueConstraints에 `parent_mb_no` 포함.

### 2.2 PEI — 하위 선정 + 마진

```sql
ALTER TABLE sp_partner_estimate_item
    ADD COLUMN selected_sub_partner_estimate_item_id BIGINT NULL AFTER selected_price,
    ADD COLUMN margin_rate INT NULL AFTER selected_sub_partner_estimate_item_id;
ALTER TABLE sp_partner_estimate_item
    ADD CONSTRAINT fk_pei_selected_sub
        FOREIGN KEY (selected_sub_partner_estimate_item_id) REFERENCES sp_partner_estimate_item(id);
```

| 컬럼 | 타입 | 의미 |
|------|------|------|
| `selected_sub_partner_estimate_item_id` | BIGINT NULL (self-FK) | (마스터딜러 PEI 전용) 선정한 하위 협력사 PEI |
| `margin_rate` | INT NULL | (마스터딜러 PEI 전용) 마스터딜러 마진율(%) |

- 자기참조 FK `fk_pei_selected_sub` (PEI → PEI).
- 마스터딜러 PEI의 `selected_price`(관리자에게 보이는 값) = 하위 선정 PEI.selected_price에 margin 적용 후 **박제**(기존 `selected_price` JSON 재사용).
- 엔티티: `SpPartnerEstimateItem.java` — `@ManyToOne SpPartnerEstimateItem selectedSubPartnerEstimateItem`(`@JoinColumn selected_sub_partner_estimate_item_id`), `Integer marginRate`.

## 3. 발주 계층 — `sp_partner_order_document` / `_item`

SQL: `alter_sp_partner_order_masterdealer.sql` (견적과 동일 패턴)

```sql
ALTER TABLE sp_partner_order_document
    ADD COLUMN parent_mb_no INT NOT NULL DEFAULT 0 AFTER mb_no;
ALTER TABLE sp_partner_order_document DROP INDEX uk_sp_partner_order_doc;
ALTER TABLE sp_partner_order_document
    ADD CONSTRAINT uk_sp_partner_order_doc UNIQUE (estimate_document_id, mb_no, parent_mb_no);

ALTER TABLE sp_partner_order_item
    ADD COLUMN selected_sub_order_item_id BIGINT NULL AFTER selected_price,
    ADD COLUMN margin_rate INT NULL AFTER selected_sub_order_item_id;
ALTER TABLE sp_partner_order_item
    ADD CONSTRAINT fk_poi_selected_sub
        FOREIGN KEY (selected_sub_order_item_id) REFERENCES sp_partner_order_item(id);
```

| 테이블 | 컬럼 | 의미 |
|--------|------|------|
| POD | `parent_mb_no` INT NOT NULL DEFAULT 0 | 0=관리자 직접 발주, 그 외=마스터딜러 재발주 |
| POI | `selected_sub_order_item_id` BIGINT NULL (self-FK) | 마스터딜러가 선정한 하위 협력사 POI |
| POI | `margin_rate` INT NULL | 마스터딜러 마진(%) |

- 엔티티: `SpPartnerOrderDocument.java`(`int parentMbNo`), `SpPartnerOrderItem.java`(`selectedSubOrderItem`, `marginRate`).
- 발주 단계에서 `selected_sub_order_item_id`/`margin_rate`는 컬럼만 마련(현 발주 화면은 견적 `selected_sub` 연동으로 동작 — [master-dealer-order.md](./master-dealer-order.md) 참조).

## 4. 회원 식별 — `g5_member.mb_1`

- 마스터딜러는 `g5_member.mb_1 = 'MASTER_DEALER'`로 구분(스키마 변경 없음, 기존 컬럼 사용).
- 백엔드 조회: `G5MemberRepository.findByMb1("MASTER_DEALER")`.
- 엔티티 `G5Member.java`의 `mb1`(`@Column(name="mb_1")`) 매핑 사용.

## 5. 영향받는 기존 컬럼(읽기 측)

| 테이블.컬럼 | 마스터딜러 시 채워지는 경로 |
|-------------|------------------------------|
| `sp_partner_estimate_document.delivery_date` | 마스터딜러 선정 저장 시 = 선정 하위들의 latest 납기 |
| `sp_partner_estimate_document.estimate_price` | 마스터딜러 선정 저장 시 = 최종가(마진 포함) 합계 |

(상세: [master-dealer-estimate.md](./master-dealer-estimate.md) §PED 요약 갱신)
