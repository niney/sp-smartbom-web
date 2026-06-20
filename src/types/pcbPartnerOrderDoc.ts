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
  orderCurrency?: string | null
  orderPriceOriginal?: number | null
  orderExchangeRate?: number | null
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
  // 선적 그룹 (물류 그룹화)
  shipmentGroupId?: number | null // 속한 선적 그룹 (null=미배치 풀)
  shipmentId?: number | null // 그룹 안에서 배정된 물리 선적 (null=미배정)
  // 선적 집계
  shipmentCount: number
  doneCount: number
}

export const partnerLabelOf = (doc: PcbPartnerOrderDoc): string =>
  doc.partnerCompanyName || doc.partnerName || String(doc.mbNo)

// 발주를 보낸 주체 표시 — parent=0 은 관리자(SamplePCB) 직접 발주
export const senderLabelOf = (doc: PcbPartnerOrderDoc): string =>
  doc.parentMbNo === 0 ? 'SamplePCB' : (doc.parentCompanyName || String(doc.parentMbNo))

// 발주가 표시 — USD 발주면 달러 원본($), 아니면 원
export const orderPriceText = (
  doc: Pick<PcbPartnerOrderDoc, 'orderCurrency' | 'orderPriceOriginal' | 'orderPrice'>,
): string => {
  if (doc.orderCurrency === 'USD') {
    return doc.orderPriceOriginal != null
      ? '$' + doc.orderPriceOriginal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '-'
  }
  return doc.orderPrice != null ? doc.orderPrice.toLocaleString('ko-KR') + '원' : '-'
}
