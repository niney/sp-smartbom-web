# Compile Log

## 2026-04-14 — Initial compilation

- **Source files scanned:** 51 (35 .vue, 16 .ts)
- **Topics created:** 8
- **Concepts discovered:** 3
- **Knowledge files found:** 1 (README.md — generic template)
- **Duration:** First compile

## 2026-06-05 — 물류/선적 도메인 추가

- **Topics updated:** shipment(신규), services-api, routing-auth
- **New topics:** shipment
- **Concepts updated:** role-based-access (역할 교대 진행 섹션 추가)
- **Schema:** schema.md 신규 생성 (기존 8토픽/3개념 + shipment)
- **Sources changed:** 7 (ShipmentTracking.vue, Shipment.types.ts, ShipmentTracking.types.ts, ShipmentDocBoard.vue, ShipmentPanel.vue, shipmentService.ts, uploadService.ts)
- **Notes:** 발주서당 N선적·항목 단위 배정·6단계 역할 교대(ADMIN↔PARTNER) 진행. 구 ShipmentProto* 목업 → Shipment* 실페이지로 통일, /shipment-proto 라우트 제거.
