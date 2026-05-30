interface FieldSet {
  field1: string | null
  field2: string | null
  field3: string | null
  field4: string | null
  field5: string | null
  field6: string | null
  field7: string | null
  field8: string | null
}

export interface PriceStep {
  breakQuantity: number
  unitPrice: number
}

export interface Price {
  distributor: string | null
  moq: number
  pkg: string
  priceSteps: PriceStep[]
  sku: string
  stock: number
  updatedDate: string | null
}

export interface Part {
  condenser: FieldSet | null
  contents: string | null
  current: FieldSet | null
  dateCode: string | null
  datasheetUrl?: string | null
  description: string | null
  id: string
  images: string | null
  inductor: FieldSet | null
  inventoryLevel: number | null
  largeCategory: string
  lastModifiedDate: string | number
  managerEmail: string | null
  managerName: string | null
  managerPhoneNumber: string | null
  manufacturerName: string
  mediumCategory: string
  memberId: string | null
  memo: string | null
  moq: number | null
  new: boolean
  offerName: string | null
  ohm: FieldSet | null
  packaging: FieldSet | null
  partName: string
  partsPackaging: string | null
  photoUrl?: string | null
  price: number | null
  prices: Price[] | null
  productName: string | null
  serviceType: string | null
  size: string | null
  smallCategory: string | null
  specs: string | null
  status: number | null
  subServiceType: string | null
  temperature: string | null
  tolerance: FieldSet | null
  voltage: FieldSet | null
  watt: FieldSet | null
  writeDate: string | number
  _id?: string
  _index?: string
  _score?: number
}

interface Value {
  normalizedValue: number | number[]
  unit: string | null
  value: string
}

export interface SelectedPrice {
  pkg: string | null
  breakQuantity: number
  unitPrice: number
  qty: number
  moq: number
  stock: number
}

export interface AnalysisMeta {
  debug?: {
    mlConfidence?: number
    mlPredictedPartNumber?: string
    searchMethod?: string
    searchScore?: number
    searchSource?: string
    searchTerm?: string
    searchTerms?: string[]
    searchValue?: string
  }
  incrementNumber: string[]
  isPcb?: boolean
  number: string[]
  originRowValues?: string[]
  package: string[]
  partNumber?: string[]
  partNumberCandidate: string[]
  referencePrefix: string | null
  referenceValue?: string
  rowIdx: number
  uuid?: string
  source?: string
  value?: Record<string, Value>
  checked?: boolean
  rfqChecked?: boolean
  deleted?: boolean
  parts?: Part
  priceOverride?: {
    unitPrice: number
    appliedAt: string
  }
  qty?: number | null
  partnerName?: string | null
}

export interface PcbPart {
  dateCode?: string | null
  description: string
  docId: string
  largeCategory: string
  manufacturerName: string
  mediumCategory: string
  moq: number | null
  offerName: string | null
  partName: string
  partsPackaging: string | null
  photoUrl?: string | null
  price: number
  prices?: Price[]
  serviceType?: string | null
  size?: string | null
  smallCategory: string | null
}

export interface PartnerEstimateItemDetail {
  id: number
  estimateItemId: number
  mbNo: number
  status: string | null
  memo: string | null
  selectedPrice: SelectedPrice | null
  partnerName: string | null
  partnerEmail: string | null
  partnerHp: string | null
  writeDate: string | null
  modifyDate: string | null
  // byItId 응답의 협력사 정보 (협력사명은 member.mbName)
  member?: { mbNo?: number; mbName?: string | null; mb2?: string | null } | null
}

export interface SpEstimateItemDTO {
  id?: number
  pcbPartDocId: string
  pcbPart?: PcbPart
  qty: number
  analysisMeta: AnalysisMeta
  selectedPrice: SelectedPrice | null
  savedPrice?: SelectedPrice | null // 서버 원본 가격 (프론트 비교용, 서버 전송 안 함)
  confirmedPrice?: SelectedPrice | null // 주문 확정 가격
  itemMarginRate?: number | null
  selectedPartnerEstimateItemDetail?: PartnerEstimateItemDetail | null
  // 발주(order) 트랙 — 레거시(selected*)와 분리 보관.
  // orderPartnerEstimateItemId가 있으면 발주 기준으로 표시/발주/저장 (없으면 레거시).
  orderPartnerEstimateItemId?: number | null
  orderSelectedPrice?: SelectedPrice | null
  orderPartnerEstimateItemDetail?: PartnerEstimateItemDetail | null
  writeDate?: string
  modifyDate?: string
}

export interface SpEstimateDetailDTO {
  id: number
  itId: string
  itName: string
  status: string
  expectedDelivery: string
  shippingFee: number
  managementFee: number
  totalAmount: number
  finalAmount: number
  memo?: string
  globalMarginRate?: number
  setQuantity?: number
  spareQuantity?: number
  writeDate: string
  modifyDate: string
  mbName?: string
  mbEmail?: string
  mbTel?: string
  mbHp?: string
  ordered?: boolean
  items: SpEstimateItemDTO[]
  files?: SpEstimateFile[]
}

export interface SpEstimateFile {
  id?: number
  originFileName: string
  pathToken: string
  size: number
  uploadFileName: string
}

export interface OrderSummary {
  quantity: number
  expectedDelivery: string
  totalAmount: number
  shippingFee: number
  managementFee: number
  finalAmount: number
  memo?: string
  globalMarginRate?: number
  setQuantity?: number
  spareQuantity?: number
}

export interface MarginSummary {
  totalCost: number
  totalMargin: number
  marginPercent: number
}

export interface CCResult<T> {
  data: T
  errorCode: number
  message: string
  result: boolean
}

export interface SpPartnerEstimateItemCreateDTO {
  estimateItemId?: number
  partnerEstimateItemId?: number | null
  mbNo: number
  selectedPrice?: string
  status?: string
  memo?: string
}

export interface PcbPartsPriceStepSearch {
  breakQuantity: number
  unitPrice: number
}

export interface PcbPartsPriceSearch {
  distributor?: string | null
  sku?: string | null
  stock?: number | null
  moq?: number | null
  pkg?: string | null
  priceSteps?: PcbPartsPriceStepSearch[]
  updatedDate?: string | null
}

export interface PcbPartsSearch {
  id?: string
  serviceType?: string
  subServiceType?: string | null
  largeCategory?: string | null
  mediumCategory?: string | null
  smallCategory?: string | null
  partName: string
  description?: string | null
  manufacturerName?: string | null
  partsPackaging?: string | null
  moq?: number | null
  prices?: PcbPartsPriceSearch[]
  memo?: string | null
  offerName?: string | null
  size?: string | null
  productName?: string | null
  photoUrl?: string | null
  datasheetUrl?: string | null
  status?: number | null
}

export interface Partner {
  mb_no: string
  mb_2: string
  mb_name: string
  mb_email: string
  mb_partner_auth: string
  mb_14: string
}

// --- Legacy types (RFQ용) ---

export interface PcbItem {
  incrementNumber: string[]
  number: string[]
  package: string[]
  partNumber?: string[]
  partNumberCandidate: string[]
  referenceValue?: string
  parts?: Part
  referencePrefix: string | null
  rowIdx: number
  source?: string
  isPcb?: boolean
  debug?: {
    searchValue?: {
      capacitance?: string
      resistance?: string
    }
  }
  value: string[]
  values: {
    capacitance?: Value
    current?: Value
    errorRange?: Value
    frequency?: Value
    resistance?: Value
    voltage?: Value
    size?: Value
    power?: Value
  }
  qty?: number | null
  selectedPrice?: SelectedPrice
  priceOverride?: {
    unitPrice: number
    appliedAt: string
  }
  checked?: boolean
  rfqChecked?: boolean
  deleted?: boolean
  originRowValues?: string[]
  uuid?: string
}

export interface SpItem {
  caId: string
  itBasic: Record<string, any>
  itBrand: string
  itCompanyName: string
  itEstimateStatus: string
  itEta: string
  itExplan: PcbItem[]
  itId: string
  itImg1: string
  itMaker: string
  itMemberMail: string
  itMemberName: string
  itMemberTel: string
  itModel: string
  itName: string
  itPrice: number
  partnerOrders: any | null
}
