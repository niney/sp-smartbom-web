# Wiki Schema

이 파일은 본 코드베이스 위키의 구조와 컨벤션을 정의한다. 첫 컴파일에서 생성되며 이후 사람·LLM이 함께 진화시킨다.

**사람:** 토픽 이름 변경/병합, 컨벤션 추가, 문서 구조 변경을 여기서 편집할 수 있다. 컴파일러가 다음 실행에서 이를 존중한다.

**컴파일러:** 소스를 분류하기 전에 이 파일을 읽고 컨벤션을 따른다. 새 토픽 발견 시 여기 추가하되, 사람 승인 없이 토픽을 제거하지 않는다.

## Topics

- `bom`: BOM 검토, 부품 매칭, 가격 산정, 마진 관리 (핵심 모듈)
- `rfq`: 협력사 견적요청, 회신, 비교
- `estimate`: 고객용 견적서 생성 및 이메일 발송
- `purchase-orders`: 발주 추적, 협력사 이행, 가격 비교
- `quote-management`: 관리자 랜딩 페이지 및 견적 목록
- `shipment`: 협력사 발주서 단위 선적/물류 6단계 진행, 발주서당 N선적·항목 단위 배정, AWB/Invoice 첨부, 마스터딜러 두 트랙(입고→출고)
- `master-dealer`: 관리자 ↔ 마스터딜러 ↔ 하위 협력사 2단 중개(견적/발주/물류), parent_mb_no 계층, selected_sub/margin 박제, 두 레포(프론트+samplepcb_xpse 백엔드). PCB도 견적·발주·물류·EQ 전 영역 2단 중개(2026-06-15)
- `services-api`: 인증, fetch 래퍼, 쿠키, 가격 계산, 파일 업로드
- `routing-auth`: 라우트 구조, 역할 기반 접근, 사용자 신원
- `ui-foundation`: 레이아웃, 공유 컴포넌트, 컴포저블, 스타일링
- `pcb-review`: SamplePCB 쇼핑몰 PCB 제작 견적(장바구니)을 관리자가 조회·검토하고 견적서를 인쇄하는 PCB 모드 전용 모듈 (BOM/PCB 앱 모드 토글). PCB 협력사 흐름의 관리자 진입점
- `pcb-partner-order`: PCB 협력사 거래 전체 생명주기 — 견적요청(sp_pcb_partner_order, diff 배정+PHP 메일) → 협력사 견적 제출 → 선정(판매가 전파+스냅샷) → 발주(sp_pcb_partner_order_document, parent_mb_no) → EQ 승인/생산(status 진행 머신) → 물류(sp_shipment order_type='PCB'). MD 견적 2단 중개·USD 다중통화(원본 보존+환율 박제) 포함. 3-프로젝트 합작(프론트+samplepcb_xpse+레거시 PHP 메일)

## Concepts

- `price-hierarchy`: 가격 흐름 (오버라이드 > 개별 마진 > 전체 마진 > 원가) + 마스터딜러 마진 박제 — connects [bom, services-api, estimate, master-dealer]
- `role-based-access`: 4역할 시스템(ADMIN/MASTER_DEALER/PARTNER/GENERAL), 라우트 게이팅 + 물류/선적의 역할 교대 진행 + 마스터딜러 forcedRole — connects [routing-auth, rfq, purchase-orders, shipment, master-dealer]
- `master-dealer-intermediation`: parent_mb_no 2단 중개 패턴(견적·발주·물류 동형), 0 센티넬, 마진 박제 — connects [master-dealer, rfq, purchase-orders, shipment]
- `sso-auth`: SamplePCB PHP 백엔드와의 쿠키 기반 SSO — connects [services-api, routing-auth]
- `set-quantity-stamping`: 세트수량 수량 박제(수량이 단일 진실) — applySetQuantities 양방향 재설정, getSetAware* 파생 계산 제거, sp_estimate_item.qty 의미가 저장 주체마다 다른 함정 — connects [bom, rfq, services-api]
- `bom-pcb-mirroring`: BOM→PCB 도메인 미러링 패턴 — 도메인 데이터는 별도 테이블 신설, 상태 없는 진행 머신은 공용+구분 컬럼(sp_shipment.order_type) 또는 기존 컬럼 재해석(EQ status), 화면은 클론, PCB 고유 단순화(항목 계층 영구 생략 vs 마진박제 점증 추가) — connects [pcb-partner-order, pcb-review, shipment, purchase-orders, rfq, master-dealer]
- `usd-currency-stamping`: USD 다중통화 박제 — 통화는 멤버 속성(g5_member.mb_currency), 원본 통화 보존+KRW 환산 병기, 선정/발주 시 환율 박제, ExchangeRateService 추상화(Eximbank→Config fallback), 표시 전수 통화 분기·@DynamicUpdate 함정 — connects [pcb-partner-order, master-dealer, services-api, pcb-review]

## Article Structure

이 위키는 `codebase` 모드이며 `.wiki-compiler.json`의 `article_sections`를 따른다. 각 토픽 문서 형식:
- **Purpose** — 이 모듈/서비스가 하는 일과 의존하는 주체
- **Architecture** — 주요 파일, 구조, 진입점
- **Talks To** — 의존성, 통신 패턴, 서비스 간 호출
- **API Surface** — 노출된 엔드포인트/내보내기 함수/인터페이스
- **Data** — 소유한 타입/테이블/큐/상태
- **Key Decisions** — 이렇게 만든 이유 (ADR/README 근거)
- **Gotchas** — 알려진 이슈, 엣지 케이스, 실패 모드
- **Sources** — 기여한 모든 소스 파일 (백틱 경로)

> 기존 컨벤션상 coverage 태그·time-decay 주석은 사용하지 않는다(코드베이스 위키, 균일성 유지).

## Naming Conventions

- 토픽 슬러그: lowercase-kebab-case (예: `purchase-orders`, `shipment`)
- 파일: `topics/{slug}.md`, 개념은 `concepts/{slug}.md`
- 링크: markdown `[제목](상대경로.md)` — `topics/` 기준 상대경로 (obsidian 위키링크 아님)
- 소스 표기: Sources 섹션은 백틱 코드 경로(`` `src/...` ``)로, 링크 아님

## Cross-Reference Rules

- 3개 이상 소스를 공유하는 토픽은 Purpose/Key Decisions에서 서로 참조
- 여러 토픽에 영향을 주는 결정은 각 토픽의 Key Decisions에 기록
- 여러 토픽에 걸친 gotcha는 각 토픽에 "(also in ...)" 식으로 표기
- 공유 API(예: `_searchWithPartnerOrders`는 purchase-orders·shipment 공유)는 변경 시 하위호환 유지를 양쪽에 명시

## Evolution Log

- 2026-06-19: `usd-currency-stamping` 개념 신규 추가 — PCB USD 다중통화(커밋 568f15b·22ab111). 통화=멤버속성(g5_member.mb_currency), 원본 보존+환율 박제(price/order_price는 KRW 유지+원본/환율 옆컬럼), ExchangeRateService 추상화(KoreaEximExchangeRateService @Primary → ConfigExchangeRateService fallback). **옛 결정 정정 2건**: (1) `pcb-partner-order`·`master-dealer`의 "PCB 견적 단계 MD는 일반 협력사·하위 재견적 없음" → PCB 견적 2단 중개 정식화(커밋 2252b5d~5a4b757, `PcbRfqDetailMaster`·sp_pcb_partner_order에 parent/selected_sub/margin). (2) "관리자→마스터딜러 견적요청 진입 미구현" → `includeMasterDealers` prop으로 해결(PCB 적용, BOM opt-in 대기). 신규 영역: PCB EQ 승인 워크플로(발주서 status 5단계 진행 머신·RECEIVER/ORDERER 역할 교대·revert·MD fallback, `PcbEqPanel`/`pcbEqWorkflow.ts`), MD 발주목록 견적건 1행 병합(`_searchGrouped`), 환율 설정 화면(`/pcb-exchange-rate`). 갱신: `pcb-partner-order`(대폭)·`master-dealer`·`pcb-review`·`routing-auth`·`services-api`·`ui-foundation` 토픽, `master-dealer-intermediation`(견적 복제·EQ 다리)·`bom-pcb-mirroring`(견적 점증·EQ status 재사용·USD 비파괴 증분)·`price-hierarchy`(USD 환산 박제)·`role-based-access`(EQ 역할 교대·ADMIN 기본라우트 /quote→/bom-review 정정) 개념. 메뉴 문구(PCB RFQ 내역→PCB 견적내역, PCB 발주→PCB 주문내역, dfdb318).
- 2026-06-11 (2차): `pcb-partner-order` 토픽 추가 — PCB 협력사 견적요청→선정→발주→물류 전 흐름(커밋 738aa4d~57e01f8). 신규 테이블 `sp_pcb_partner_order`(견적행, diff 배정·선정 스냅샷)·`sp_pcb_partner_order_document`(발주서, parent_mb_no 2단 중개)·`sp_shipment.order_type` 공용화. `bom-pcb-mirroring` 개념 추가 — 데이터 분리/진행 머신 공용/화면 클론 기준. `pcb-review`(협력사 흐름 진입점·it_24 단일화·PcbShopOrder), `shipment`(PCB 트랙·orderType 필터 전수), `master-dealer`(PCB 단순형 2단 중개·myPartnerSummaries), `routing-auth`(PCB 라우트 6개), `rfq`/`purchase-orders`/`services-api`/`ui-foundation` 교차참조 갱신. `master-dealer-intermediation`에 PCB 인스턴스, `role-based-access`에 PCB 접근 범위 반영.
- 2026-06-11: `pcb-review` 토픽 추가 — BOM/PCB 앱 모드 토글(`useAppMode`, localStorage `app_mode`)과 PCB 검토 리스트/상세/견적서 인쇄 모달. `set-quantity-stamping` 개념 추가 — 세트수량 수량 박제 전환(9d7bb87), getSetAware* 파생 계산 제거, 견적 비교 탭 적용→롤백(e278168→c7888f8) 이력, `sp_estimate_item.qty` 의미 차이 함정. `bom`/`rfq`/`services-api`에 박제 모델, `routing-auth`/`ui-foundation`에 PCB 라우트·모드 토글, `master-dealer`/`rfq`에 관리자 readonly 위임(77bcb73) 반영. `price-hierarchy` 세트수량 섹션을 박제 모델로 갱신.
- 2026-06-07: `master-dealer` 토픽 + `master-dealer-intermediation` 개념 추가 — 관리자 ↔ 마스터딜러 ↔ 하위 협력사 2단 중개(견적/발주/물류), `parent_mb_no` 0 센티넬 계층, `selected_sub`/`margin_rate` 마진 박제. `role-based-access`를 4역할(MASTER_DEALER)+`forcedRole`로 확장, `price-hierarchy`에 마진 박제 추가. `rfq`/`purchase-orders`/`shipment`/`routing-auth`에 마스터딜러 분기·격리 교차참조, `shipment`에 주문건 그룹화(입고→출고) 반영. `doc/master-dealer*.md` 5개 전수 반영(10토픽/4개념).
- 2026-06-05: `shipment`(물류/선적) 토픽 추가 — 발주서당 N선적·항목 단위 배정·6단계 역할 교대 진행. `services-api`에 `uploadService`/`shipmentService`, `routing-auth`에 `/shipment-tracking` 반영, `role-based-access`에 역할 교대 진행 패턴 추가. 본 schema.md 신규 생성(기존 8토픽/3개념 + shipment).
- 2026-04-14: 초기 컴파일 (8 토픽, 3 개념, 51 소스).
