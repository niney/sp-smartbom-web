# SmartBOM 프로세스 문서

`sp-smartbom-web`(프론트) + `samplepcb_xpse`(백엔드)를 함께 분석하여 사이트의 동작 방식을 페이지/기능 단위로 정리한 문서 모음입니다.

## 분석 방법

- 각 문서는 **프론트(view/component)** 와 **백엔드(resource/service)** 를 매핑하여 화면 동작 → API → 데이터 모델까지 한 흐름으로 기술합니다.
- 백엔드 프로젝트 경로: `D:\work\workspace_other\samplepcb_xpse`
- API 문서(Swagger): `localhost:8081/v3/api-docs/sp-api`

## 문서 목록

### BOM 검토
| 문서 | 대상 | 상태 |
|------|------|------|
| [bom-review.md](./bom-review.md) | BOM 검토 페이지 개요 (목록 + 상세 요약) | ✅ 작성 |
| [bom-review-detail-frontend.md](./bom-review-detail-frontend.md) | 상세 페이지 — 프론트 전수(컴포넌트/composable/service, 파일:줄) | ✅ 작성 |
| [bom-review-detail-backend.md](./bom-review-detail-backend.md) | 상세 페이지 — 백엔드 전수(resource/service/repo/entity/mapper/DTO) | ✅ 작성 |
| [bom-review-detail-flows.md](./bom-review-detail-flows.md) | 상세 페이지 — 시나리오별 end-to-end 흐름 | ✅ 작성 |
| [bom-review-detail-data.md](./bom-review-detail-data.md) | 상세 페이지 — 테이블·컬럼·DTO 필드 매핑 레퍼런스 | ✅ 작성 |

> `bom-review.md`는 개요/입문용, `bom-review-detail-*`은 상세 페이지를 빠짐없이 파헤친 전수 문서입니다.

### RFQ
| 문서 | 대상 | 상태 |
|------|------|------|
| [rfq-history.md](./rfq-history.md) | RFQ 내역 리스트 (관리자/협력사 분기) | ✅ 작성 |
| [rfq-detail.md](./rfq-detail.md) | RFQ 상세 — 협력사 견적 입력/회신 | ✅ 작성 |
| [rfq-backend.md](./rfq-backend.md) | RFQ 백엔드 전수 (resource/service/repo 쿼리/entity/DTO) | ✅ 작성 |
| [rfq-data.md](./rfq-data.md) | RFQ 테이블·컬럼·DTO 필드 매핑 + statusStyle | ✅ 작성 |
| [quote-comparison.md](./quote-comparison.md) | 견적 비교 탭 — 진입 경로·추천·선정·상태 전이 | ✅ 작성 |

### BOM 발주 / 주문
| 문서 | 대상 | 상태 |
|------|------|------|
| [bom-order.md](./bom-order.md) | BOM 발주 프론트 (주문 리스트 + 발주 상세, order 트랙) | ✅ 작성 |
| [bom-order-backend.md](./bom-order-backend.md) | 발주 백엔드 전수 (주문리스트·발주생성·선정·엔티티/DTO) | ✅ 작성 |
| [bom-order-data.md](./bom-order-data.md) | 발주 테이블·DTO 매핑 + 견적↔발주 트랙 + 흐름 | ✅ 작성 |
| [bom-order-mouser.md](./bom-order-mouser.md) | Mouser 주문 API 연동 — Cart→Order·부분배송·SKU 박제·발주 실행·프론트 통합 | 🔨 구현(실주문 테스트 남음) |
| [bom-order-mouser-handoff.md](./bom-order-mouser-handoff.md) | Mouser 연동 인수인계 — 현재 상태·실주문 절차·남은 작업·함정 | 🔖 HANDOFF |
| [bom-order-digikey.md](./bom-order-digikey.md) | DigiKey 발주 API 연동 설계 — 3-legged OAuth·미리보기 전략·재사용/신규 분류·단계 계획 | 📐 설계(구현 전) |

### 물류/선적
| 문서 | 대상 | 상태 |
|------|------|------|
| [shipment.md](./shipment.md) | 물류/선적 개요 (발주서별 선적 진행, 6단계 역할 교대) | ✅ 작성 |
| [shipment-frontend.md](./shipment-frontend.md) | 선적 프론트 전수 (목록/보드/패널/모델/service) | ✅ 작성 |
| [shipment-backend.md](./shipment-backend.md) | 선적 백엔드 전수 (보드/생성/진행/배정/삭제, sp_shipment) | ✅ 작성 |
| [shipment-data.md](./shipment-data.md) | 선적 테이블·DTO 매핑 + 6단계 + 흐름 | ✅ 작성 |

### 마스터딜러 (MASTER_DEALER) 2단 중개
| 문서 | 대상 | 상태 |
|------|------|------|
| [master-dealer.md](./master-dealer.md) | 개요 — 3자 구조·parent_mb_no·역할·단계별 요약·end-to-end·격리·운영주의 | ✅ 작성 |
| [master-dealer-data.md](./master-dealer-data.md) | DB 변경 전수 — 소속 테이블·견적/발주 parent_mb_no/UK·selected_sub/margin·마이그레이션 SQL | ✅ 작성 |
| [master-dealer-estimate.md](./master-dealer-estimate.md) | 견적 계층(1~4단계) — 역할분리·소속매핑·parent 기록·격리·비교/선정/마진·RFQ 상세 화면 | ✅ 작성 |
| [master-dealer-order.md](./master-dealer-order.md) | 발주 계층(5단계) — POD parent·발주 준비 API·마스터딜러 발주 상세 화면 | ✅ 작성 |
| [master-dealer-shipment.md](./master-dealer-shipment.md) | 물류(6단계) — 두 트랙 격리·parentMbNo 노출·발주서별 역할 자동 전환 | ✅ 작성 |

> `63ac4e6` 이후 추가된 마스터딜러 2단 중개(관리자 ↔ 마스터딜러 ↔ 하위 협력사) 작업 전수입니다.

> 새 페이지/기능을 분석할 때마다 문서를 추가하고 이 표를 갱신합니다.
