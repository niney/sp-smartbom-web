// 선적 단건 (응답)
export interface SpShipmentDTO {
  id: number
  partnerOrderDocumentId: number
  status: string | null
  carrier: string | null
  trackingNumber: string | null
  trackingUrl: string | null
  shippedAt: string | null
  customsClearedAt: string | null
  arrivedAt: string | null
  deliveredAt: string | null
  notes: string | null
  writeDate: string | null
  modifyDate: string | null
  assignedItemIds: number[]
}

// 생성/수정 요청 본문
export interface SpShipmentUpsertDTO {
  status: string | null
  carrier: string | null
  trackingNumber: string | null
  trackingUrl: string | null
  shippedAt: string | null
  customsClearedAt: string | null
  arrivedAt: string | null
  deliveredAt: string | null
  notes: string | null
  assignedItemIds: number[]
}

// 발주서 첨부
export interface PartnerOrderFile {
  id: number
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType: string | null
}

// _searchWithPartnerOrders 응답의 발주서 (items 없음)
export interface PartnerOrderWithShipments {
  id: number
  mbNo: number
  partnerName: string | null
  status: string | null
  orderPrice: number | null
  memo: string | null
  deliveryDate: string | null
  paymentTerms: string | null
  remittedAt: string | null
  files: PartnerOrderFile[] | null
  shipments: SpShipmentDTO[] | null
  writeDate: string | null
  modifyDate: string | null
}

// _searchWithPartnerOrders 응답의 견적
export interface EstimateWithOrders {
  id: number
  itId: string
  itName: string
  status: string
  totalAmount: number | null
  finalAmount: number | null
  itemCount: number
  writeDate: string
  mbName: string | null
  partnerOrders: PartnerOrderWithShipments[]
}

export interface SearchResponse {
  result: boolean
  data: EstimateWithOrders[]
  totalCount: number
}

// byItId 응답의 항목 (orderItemId, orderStatus 포함)
export interface PartnerOrderItem {
  estimateItemId: number
  pcbPartDocId: string
  qty: number
  partName: string | null
  description: string | null
  manufacturerName: string | null
  partsPackaging: string | null
  size: string | null
  offerName: string | null
  selectedPrice: any
  orderItemId: number | null
  orderSelectedPrice: any
  orderStatus: string | null
  orderMemo: string | null
  orderDateCode: string | null
  orderDeliveryDate: string | null
  orderWriteDate: string | null
  orderModifyDate: string | null
}

export interface PartnerOrderDetail {
  estimateDocumentId: number
  itId: string
  itName: string
  estimateStatus: string
  id: number
  mbNo: number
  partnerName: string | null
  status: string | null
  orderPrice: number | null
  memo: string | null
  deliveryDate: string | null
  writeDate: string | null
  modifyDate: string | null
  items: PartnerOrderItem[]
}

export interface PartnerOrderDetailResponse {
  result: boolean
  message: string
  errorCode: number
  data: PartnerOrderDetail[]
}

// 평탄화된 행 — 부모 reference 직접 임베드
export interface FlattenedShipmentRow {
  shipment: SpShipmentDTO
  partnerOrder: PartnerOrderWithShipments
  estimate: { id: number; itId: string; itName: string; status: string }
}

export interface EmptyOrderRow {
  partnerOrder: PartnerOrderWithShipments
  estimate: { id: number; itId: string; itName: string; status: string }
}

// status / carrier 추천값
export const STATUS_SUGGESTIONS = ['출고준비', '선적중', '통관중', '입고완료']
export const CARRIER_SUGGESTIONS = ['DHL', 'FedEx', 'UPS', '한진택배', 'CJ대한통운', 'EMS']
