// 물류/선적 목록(_searchWithPartnerOrders) 응답 DTO.
// 진행 상세(ProtoData 등)는 Shipment.types.ts 참조.

// 선적 단건 (목록 응답에 포함). 좌측 목록은 status 만 사용한다.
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
  parentMbNo: number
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

// 좌측 발주서 목록 행 (선적 진행 집계)
export interface ShipmentListRow {
  partnerOrderId: number
  mbNo: number
  parentMbNo: number
  itName: string
  itId: string
  partnerName: string | null
  orderStatus: string | null
  shipmentCount: number
  doneCount: number
  started: boolean
  allDone: boolean
}

// 마스터딜러 전용: 주문건(itId) 단위 묶음 — 입고(하위에서 받기) / 출고(관리자에 보내기)
export interface MasterDealerGroup {
  itId: string
  itName: string
  inbound: ShipmentListRow[] // parent_mb_no=나 : 하위 협력사 → 마스터딜러 (관리자 역할)
  outbound: ShipmentListRow[] // mb_no=나, parent=0 : 마스터딜러 → 관리자 (협력사 역할)
  inboundAllDone: boolean // 입고 전건 완료 여부 (출고 게이팅 기준)
  hasInbound: boolean
}

// 관리자 전용: 주문건(itId) 단위 묶음 — 협력사별 발주서 (방향 구분 없음)
export interface ShipmentOrderGroup {
  itId: string
  itName: string
  orders: ShipmentListRow[]
}
