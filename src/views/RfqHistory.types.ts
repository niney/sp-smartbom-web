import type { PcbItem, PcbPart } from '../types/bom'

export interface MetaItemData {
  estimatePrice?: string
}

export interface FileInfo {
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
}

export interface ItemBasic {
  fileInfo: FileInfo
  quantity: number
  expectedDelivery: string
  shippingFee: number
  managementFee: number
  totalAmount: number
  finalAmount: number
  memo: string
}

export interface PartnerOrder {
  id: number
  itId: string
  partnerMbNo: number
  metaItem: Record<string, MetaItemData> | null
  status: string
  isSelectPartner: number
  price: number | null
  forwarder: string | null
  shipping: string | null
  tracking: string | null
  estimateFile1Subj: string | null
  estimateFile1: string | null
  memo: string | null
  writeDate: string | null
  modifyDate: string | null
  // 아이템 정보
  itemName: string
  itemMaker: string
  itemModel: string
  itemBrand: string
  itemImg1: string
  itemBasic: ItemBasic | null
  itemExplan: PcbItem[] | null
  // 파트너 정보
  partnerMbId: string
  partnerName: string
  partnerNick: string
  partnerEmail: string
  partnerHp: string
}

export interface SearchResponse {
  currentPage: number
  data: PartnerOrder[]
  totalCount: number
  size: number
  result: boolean
}

export interface DetailResponse {
  data: PartnerOrder
  errorCode: number
  message: string
  result: boolean
}

export interface PartnerEstimate {
  id: number
  mbNo: number
  partnerName: string | null
  status: string | null
  estimatePrice: number | null
  memo: string | null
  deliveryDate: string | null
  writeDate: string | null
  modifyDate: string | null
}

export interface EstimateDoc {
  id: number
  itId: string
  itName: string
  status: string
  expectedDelivery: string | null
  totalAmount: number | null
  finalAmount: number | null
  memo: string | null
  globalMarginRate: number | null
  itemCount: number
  writeDate: string | null
  modifyDate: string | null
  // 회원 정보
  mbId: string | null
  mbName: string | null
  mbEmail: string | null
  mbHp: string | null
  mbTel: string | null
  // 협력사 견적서 목록
  partnerEstimates: PartnerEstimate[]
}

export interface EstimateDocSearchResponse {
  currentPage: number
  data: EstimateDoc[]
  totalCount: number
  size: number
  result: boolean
}

// 견적서 상세 (SpPartnerEstimateDocDetailDTO)
export interface SelectedPrice {
  pkg: string | null
  breakQuantity: number
  unitPrice: number
  qty: number
  moq: number
  stock: number
}

export interface FileDTO {
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
}

export interface ItemDTO {
  estimateItemId: number
  pcbPartDocId: string
  qty: number
  analysisMeta: unknown | null
  selectedPrice: SelectedPrice | null
  // pcb_parts
  partName: string | null
  description: string | null
  manufacturerName: string | null
  partsPackaging: string | null
  moq: number | null
  price: number | null
  offerName: string | null
  // partner_estimate_item
  partnerEstimateItemId: number | null
  partnerSelectedPrice: SelectedPrice | null
  partnerStatus: string | null
  partnerMemo: string | null
  partnerDateCode: string | null
  partnerDeliveryDate: string | null
  partnerWriteDate: string | null
  partnerModifyDate: string | null
  // 마스터딜러 PEI 전용 — 선정/마진 복원용
  selectedSubPartnerEstimateItemId?: number | null
  marginRate?: number | null
  partnerFiles: FileDTO[]
}

export interface EstimateDetail {
  id: number
  itId: string
  itName: string
  status: string
  expectedDelivery: string | null
  totalAmount: number | null
  finalAmount: number | null
  memo: string | null
  setQuantity?: number | null
  spareQuantity?: number | null
  mbNo: number
  partnerName: string | null
  masterDealer?: boolean // 협력사가 마스터딜러인지 (백엔드: g5_member.mb_1='MASTER_DEALER')
  writeDate: string | null
  modifyDate: string | null
  items: ItemDTO[]
  files: FileDTO[]
}

export interface EstimateDetailResponse {
  result: boolean
  message: string
  errorCode: number
  data: EstimateDetail
}

export interface EstimateDetailListResponse {
  result: boolean
  message: string
  errorCode: number
  data: EstimateDetail[]
}

// 기본 견적서 상세 (SpEstimateDetailDTO - /api/spEstimates/{id})
export interface BaseEstimateItem {
  id: number
  pcbPartDocId: string
  pcbPart?: PcbPart | null
  qty: number
  analysisMeta: string | null
  selectedPrice: string | null
  selectedPartnerEstimateItemId: number | null
  // 발주(order) 트랙: BOM 발주에서 저장 시 기록되는 병렬 필드.
  // orderPartnerEstimateItemId가 있으면 발주 트랙, null이면 레거시(selected*) 트랙으로 동작.
  orderPartnerEstimateItemId?: number | null
  orderSelectedPrice?: string | null
}

export interface BaseEstimateDetail {
  id: number
  itId: string
  itName: string
  status: string
  expectedDelivery: string | null
  shippingFee: number | null
  managementFee: number | null
  totalAmount: number | null
  finalAmount: number | null
  memo: string | null
  globalMarginRate: number | null
  setQuantity?: number | null
  spareQuantity?: number | null
  writeDate: string | null
  modifyDate: string | null
  items: BaseEstimateItem[]
  files: FileDTO[]
}

export interface BaseEstimateDetailResponse {
  result: boolean
  message: string
  errorCode: number
  data: BaseEstimateDetail
}
