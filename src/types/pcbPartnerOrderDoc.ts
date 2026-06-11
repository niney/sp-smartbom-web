// PCB 협력사 발주서 (sp_pcb_partner_order_document) — 백엔드 SpPcbPartnerOrderDocDTO 대응
export interface PcbPartnerOrderDoc {
  id: number
  itId: string
  mbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  parentMbNo: number
  parentCompanyName: string | null
  pcbPartnerOrderId: number | null
  status: string
  orderPrice: number | null
  memo: string | null
  deliveryDate: string | null
  paymentTerms: string | null
  remittedAt: string | null
  writeDate: string
  modifyDate: string | null
  // 카트/상품 보강 (목록 표시용)
  itName: string | null
  file: string | null
  ctQty: number | null
  mqty: string | null
  // 선적 집계
  shipmentCount: number
  doneCount: number
}

export const partnerLabelOf = (doc: PcbPartnerOrderDoc): string =>
  doc.partnerCompanyName || doc.partnerName || String(doc.mbNo)

// 발주를 보낸 주체 표시 — parent=0 은 관리자(SamplePCB) 직접 발주
export const senderLabelOf = (doc: PcbPartnerOrderDoc): string =>
  doc.parentMbNo === 0 ? 'SamplePCB' : (doc.parentCompanyName || String(doc.parentMbNo))
