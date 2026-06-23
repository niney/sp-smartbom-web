import { mainMoneyText, subMoneySuffix } from '../utils/currency'

// PCB 협력사 발주서 (sp_pcb_partner_order_document) — 백엔드 SpPcbPartnerOrderDocDTO 대응
export interface PcbPartnerOrderDoc {
  id: number
  itId: string
  mbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  parentMbNo: number
  parentCompanyName: string | null
  reorderRound?: number // A/S 재발주 회차 (0=원주문, 1..=A/S 회차)
  destinationCountry?: string | null // 배송 목적지 국가 (KR/CN/VN, 기본 KR)
  pcbPartnerOrderId: number | null
  status: string
  orderPrice: number | null
  orderCurrency?: string | null
  orderPriceOriginal?: number | null
  orderExchangeRate?: number | null
  // 부화폐(위안화) 보조 — 부화폐로 입력한 발주만
  orderSubCurrency?: string | null
  orderSubPriceOriginal?: number | null
  orderSubExchangeRate?: number | null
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
  // 출고 게이팅 (미배치 풀 전용) — 입고 선적 최종완료 or (입고없음 and 생산완료)
  outboundReady?: boolean
  // 발주 내역 '내 차례' — 백엔드 단일 규칙으로 채워짐(행 강조 ⚡)
  myTurn?: boolean
}

export const partnerLabelOf = (doc: PcbPartnerOrderDoc): string =>
  doc.partnerCompanyName || doc.partnerName || String(doc.mbNo)

// 발주를 보낸 주체 표시 — parent=0 은 관리자(SamplePCB) 직접 발주
export const senderLabelOf = (doc: PcbPartnerOrderDoc): string =>
  doc.parentMbNo === 0 ? 'SamplePCB' : (doc.parentCompanyName || String(doc.parentMbNo))

// 배송 목적지 국가 라벨 — 협력사가 물건을 보낼 도착지(기본 한국)
export const DESTINATION_LABELS: Record<string, string> = {
  KR: '🇰🇷 한국',
  CN: '🇨🇳 중국',
  VN: '🇻🇳 베트남',
}
export const destinationLabelOf = (c?: string | null): string =>
  c ? (DESTINATION_LABELS[c] ?? c) : '지정 안 함'

// 목적지 국가별 받는 거점 주소 — 백엔드 PcbDestinationAddress 와 동기화(표시 전용, 인보이스는 백엔드가 박제).
// 국내(택배) 모드에서 협력사가 보낼 '받는 곳' 안내용.
export const DESTINATION_ADDRESSES: Record<string, { company: string; address: string }> = {
  KR: {
    company: 'SAMPLE PCB Co.,LTD',
    address: '#1303, Building A, Gwangmyeong SK Technopark, 60 Haan-ro, Gwangmyeong-si, Gyeonggi-do, Republic of Korea / 14322',
  },
  CN: {
    company: 'SAMPLE PCB (Shenzhen) Co., Ltd.',
    address: 'Room 801, Building B, Tianan Cyber Park, Futian District, Shenzhen, Guangdong, China / 518040',
  },
  VN: {
    company: 'SAMPLE PCB Vietnam Co., Ltd.',
    address: 'Lot E2, Thang Long Industrial Park, Dong Anh District, Hanoi, Vietnam',
  },
}

// 발주가 표시 — 주화폐 정본(USD 달러$ / KRW 원) + 부화폐(위안화) 병기
export const orderPriceText = (
  doc: Pick<PcbPartnerOrderDoc,
    'orderCurrency' | 'orderPriceOriginal' | 'orderPrice' | 'orderSubCurrency' | 'orderSubPriceOriginal'>,
): string =>
  mainMoneyText(doc.orderCurrency, doc.orderPriceOriginal, doc.orderPrice)
  + subMoneySuffix(doc.orderSubCurrency, doc.orderSubPriceOriginal)
