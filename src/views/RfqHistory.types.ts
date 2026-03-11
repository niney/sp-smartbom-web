export interface PartnerOrder {
  id: number
  itId: string
  partnerMbNo: number
  metaItem: string | null
  status: string
  isSelectPartner: number
  price: number | null
  forwarder: string
  shipping: string
  tracking: string
  estimateFile1Subj: string
  estimateFile1: string
  memo: string
  writeDate: string | null
  modifyDate: string | null
  // 아이템 정보
  itemName: string
  itemMaker: string
  itemModel: string
  itemBrand: string
  itemImg1: string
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
