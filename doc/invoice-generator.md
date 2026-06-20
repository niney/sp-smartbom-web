# 상업송장(Commercial Invoice) 생성기 — 그룹 선적

협력사가 그룹 선적에 첨부하던 인보이스를 **자동 생성**한다. 그룹에 묶인 견적건(발주서) 데이터로
송장을 자동 채우고, HS CODE·중량·발송인 주소만 편집 팝업에서 채운 뒤 **엑셀(xlsx)·PDF**로 만들어
기존 `invoiceFile` 슬롯에 첨부한다. 선적 그룹 모델은 [shipment-group.md](./shipment-group.md) 참조.

원본 양식 분석/시각화: `tmp/invoice-structure-visual.html`, 추출본 `tmp/_invoice_extract/`.

---

## 1. 범위 — 인보이스 = 선적(sp_shipment) 1건당 1장

한 그룹에 선적 1~N. **인보이스는 선적 1건당 1장**이고, 품목 라인 = 그 선적에 배정된 견적건들
(`doc.shipment_id = 이 선적`). 생성은 **보내는측(협력사/sender) 전용** — 받는측·관리자는 첨부 파일만 본다.

## 2. 자동 채움 매핑

| 인보이스 필드 | 소스 | 비고 |
|--------------|------|------|
| 헤더 SHIPPER 회사명 | `G5ShopItem.it_company_name` | 첫 품목 |
| 발송인 담당/전화 | `it_member_name` / `it_member_tel` | 첫 품목 |
| 발송인 **주소** | — | **직접 입력** |
| 수하인 | parent=0 → SamplePCB 기본값 / MD → 회사명 | 편집 가능 |
| 품목(1 견적건=1행) | `cart.itName` / `cart.ctQty` / `orderCurrency` / `orderPriceOriginal` | USD |
| 단가 | `총액 ÷ 수량` 역산 | 편집 시 `단가 × 수량` 재계산 |
| **HS CODE / 순중량·총중량** | — | **직접 입력** |
| Invoice No. | `PCB-{groupId}-{shipmentId}` | 편집 가능 |
| 합계 | Σ 행 금액 | 자동 |

## 3. 백엔드 (samplepcb_xpse)

- `pojo/SpInvoiceDTO.java` — 송장 편집 모델(+ `Item`).
- `service/SpShipmentInvoiceService.java` — `getDraft`(저장본 우선, 없으면 조립) / `save` / `renderXlsx`.
  보내는측 검증(`requireSenderShipment`). 영속화는 `sp_shipment.invoice_data`(JSON).
- `service/invoice/SpInvoiceXlsxRenderer.java` — POI 로 INVOICES 시트 생성(영중 라벨·블록·품목표 N행·합계).
  xlsx 는 폰트 임베딩 불필요(Excel 이 CJK 렌더).
- `resource/SpShipmentInvoiceResource.java` `/api/spShipments/{shipmentId}/invoice`
  | 메서드·경로 | 용도 |
  |-------------|------|
  | `GET /draft` | 자동 채운(또는 저장된) 송장 데이터 |
  | `POST /save` | 편집본 영속화(PDF 첨부 전) |
  | `POST /xlsx` | 편집본 영속화 + 엑셀 바이트(`ResponseEntity<byte[]>`) |
- `domain/entity/SpShipment` + `invoiceData`(TEXT). 마이그레이션 `alter_sp_shipment_invoice_data.sql` **수동 적용**.

## 4. 프론트 (sp-smartbom-web)

- `services/shipmentService.ts` — `Invoice`/`InvoiceItem` 타입 + `getInvoiceDraft`/`saveInvoiceDraft`/`renderInvoiceXlsx`(Blob).
- `components/shipment/InvoiceEditorModal.vue` — 편집 팝업(발송인/수하인/메타/품목 인라인 편집) + **미리보기 DOM**.
  - **엑셀**: 백엔드 `/xlsx` → Blob → `uploadShipmentFile`(파일서버 pathToken) → `ProtoFile` → `generated` emit.
  - **PDF**: `saveInvoiceDraft` 후 미리보기 DOM 을 `html2canvas-pro`+`jspdf` 로 캡처(브라우저 CJK 폰트) → Blob → 동일 첨부.
  - 미리보기는 인라인 hex 스타일 흰 문서(Tailwind `oklch` 회피 + html2canvas 안정).
- `components/shipment/ShipmentPanel.vue` — `enableInvoiceGen` prop. 선적요청 전이의 `invoiceFile` 자리에
  "🧾 인보이스 생성" 버튼 → 모달. `generated` → `form.invoiceFile` 첨부(이후 '진행'에서 커밋).
  모달은 `defineAsyncComponent` + `v-if` 로 **지연 로딩**(jspdf/html2canvas 코드 스플릿).
- `PcbShipmentGroupBoard.vue` — `:enable-invoice-gen="canManage"`(보내는측만) 전달.
- 의존성 추가: `jspdf`, `html2canvas-pro`(Tailwind v4 oklch 지원 포크). `npm i --legacy-peer-deps`.

## 5. 운영 주의 / 결정

1. **마이그레이션 수동 적용 필수** — `alter_sp_shipment_invoice_data.sql`. 백엔드 **재시작** 필요.
2. **단가 vs 총액** — 자동 조립은 총액(`orderPriceOriginal`) 기준, 단가 = 총액÷수량 역산. 편집 시 `단가×수량`으로 행 금액 재계산.
3. **저장본 우선** — `getDraft` 는 저장된 `invoice_data` 가 있으면 그대로 반환(사용자 편집 우선). 선적 배정이
   바뀐 뒤 다시 자동 조립하려면 저장본을 비워야 한다(향후 "재조립" 버튼 여지).
4. **생성 위치** — 선적요청 전이의 invoiceFile 자리(협력사 첫 단계). 국내도착 이후 교체 자리에는 미연결(향후 확장).
5. 검증: 백엔드 `gradlew compileJava`, 프론트 `vue-tsc -b` + `vite build`(모달은 별도 청크).
