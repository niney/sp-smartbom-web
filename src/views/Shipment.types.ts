// ──────────────────────────────────────────────────────────────────────────
// 선적 진행 — 발주서(partnerOrderDocumentId) 단위 단일 진행.
//
// 상태/전이/필수값 검증은 프론트가 담당하고(역할별 단계 주체), 서버는 영속화만 한다.
// 데이터는 백엔드(GET/PUT /api/spPartnerOrders/{docId}/shipment)에 저장되며,
// 관리자 ↔ 협력사가 같은 발주서를 열면 동일한 진행 상태를 공유한다.
// 첨부(AWB/Invoice)는 외부 파일서버에 실제 업로드(serviceType='bom_shipment') 후 pathToken을 보관한다.
//
// 선적 모드:
//  - international(기본): 국제 6단계(선적 준비→선적 요청→선적→국내도착→통관→완료). 통관·상업송장·AWB.
//  - domestic(국내): leg 양쪽 국가가 같을 때(예: 마스터딜러(중국)↔협력사(중국)). 택배 3단계
//    (배송준비→배송중→배송완료). 통관/인보이스 없이 택배회사+송장번호로 진행한다.
//  - 모드는 선적 생성 시 백엔드가 leg 국가로 박제(이후 불변). BOM/기존/국제 선적은 international.
// ──────────────────────────────────────────────────────────────────────────

export type ProtoRole = 'ADMIN' | 'PARTNER'
export type ShipmentMode = 'international' | 'domestic'

// 선적 첨부 파일 — 외부 파일서버에 실제 업로드 후 메타데이터(pathToken)를 보관한다.
export interface ProtoFile {
  name: string // 원본 파일명
  size: number
  at: string // ISO — 첨부 시각
  by: ProtoRole // 첨부 주체
  pathToken: string // 파일서버 다운로드 토큰
  uploadFileName: string // 서버 저장 파일명
}

export interface ProtoHistoryEntry {
  at: string // ISO
  by: ProtoRole
  fromStatus: string
  toStatus: string
  note: string
}

export interface ProtoData {
  id: number | null // 선적 ID (null = 신규/미저장)
  mode: ShipmentMode // 선적 모드 (생성 시 박제, 기본 international)
  status: string
  shipDate: string // 출고예정일 (협력사, 선적 요청 시 / 국내 미사용)
  shippedAt: string // 실제 선적일 (관리자, 선적 확정 시 / 국내 미사용)
  caseIdRequired: boolean // Case ID 필요 체크 (협력사, 국제 전용)
  caseId: string // Case ID 값 (관리자, 국제 전용)
  trackingNo: string // Tracking No (국제) / 송장번호 (국내)
  carrier: string // 택배회사 (국내 전용)
  domesticCountry: string // 국내 모드 국가 'KR'|'CN' (국제이면 '')
  airWaybillFile: ProtoFile | null // Air Waybill (국제) / 송장내역 (국내)
  invoiceFile: ProtoFile | null // Invoice (국제) / 거래명세서 (국내)
  memo: string // 메모 (둘 다 항상)
  history: ProtoHistoryEntry[]
  updatedAt: string | null
  updatedBy: ProtoRole | null
  assignedItemIds: number[] // 이 선적에 배정된 발주항목 ID (BOM 전용)
  shipQty?: number | null // 출고수량 (PCB 분할 선적 기록용, BOM 미사용)
}

// 진행 단계 (순서대로) — 국제 6단계
export const PROTO_STATUSES = [
  '선적 준비',
  '선적 요청',
  '선적',
  '국내도착',
  '통관',
  '완료',
] as const

// 국내 3단계
export const DOMESTIC_STATUSES = ['배송준비', '배송중', '배송완료'] as const

export const PROTO_DEFAULT_STATUS = '선적 준비'
export const DOMESTIC_DEFAULT_STATUS = '배송준비'

// 모드별 단계 배열.
export function statusesOf(mode: ShipmentMode): readonly string[] {
  return mode === 'domestic' ? DOMESTIC_STATUSES : PROTO_STATUSES
}

export function createDefaultProtoData(mode: ShipmentMode = 'international'): ProtoData {
  return {
    id: null,
    mode,
    status: mode === 'domestic' ? DOMESTIC_DEFAULT_STATUS : PROTO_DEFAULT_STATUS,
    shipDate: '',
    shippedAt: '',
    caseIdRequired: false,
    caseId: '',
    trackingNo: '',
    carrier: '',
    domesticCountry: '',
    airWaybillFile: null,
    invoiceFile: null,
    memo: '',
    history: [],
    updatedAt: null,
    updatedBy: null,
    assignedItemIds: [],
  }
}

// 현재 상태에서 진행할 다음 상태. (선형 흐름)
export function nextStatusOf(mode: ShipmentMode, current: string): string | null {
  if (mode === 'domestic') {
    switch (current) {
      case '배송준비':
        return '배송중'
      case '배송중':
        return '배송완료'
      default:
        return null
    }
  }
  switch (current) {
    case '선적 준비':
      return '선적 요청'
    case '선적 요청':
      return '선적'
    case '선적':
      return '국내도착'
    case '국내도착':
      return '통관'
    case '통관':
      return '완료'
    default:
      return null
  }
}

// 해당 상태로 진입시키는(= 그 단계를 진행하는) 주체.
export function actorForStatus(mode: ShipmentMode, status: string): ProtoRole | null {
  if (mode === 'domestic') {
    switch (status) {
      case '배송중':
        return 'PARTNER' // 보내는측이 택배 발송(택배회사·송장번호 입력)
      case '배송완료':
        return 'ADMIN' // 받는측(MD/관리자)이 수령확인
      default:
        return null
    }
  }
  switch (status) {
    case '선적 요청':
      return 'PARTNER'
    case '선적':
      return 'ADMIN'
    case '국내도착':
      return 'PARTNER'
    case '통관':
      return 'ADMIN'
    case '완료':
      return 'ADMIN'
    default:
      return null
  }
}

export type ProtoFieldKey =
  | 'shipDate'
  | 'shippedAt'
  | 'caseIdRequired'
  | 'invoiceFile'
  | 'trackingNo'
  | 'caseId'
  | 'airWaybillFile'
  | 'carrier'

export interface TransitionField {
  key: ProtoFieldKey
  required: boolean
}

// 각 전이에서 채우는 필드.
export function fieldsForTransition(
  mode: ShipmentMode,
  toStatus: string | null,
  data?: ProtoData,
): TransitionField[] {
  if (mode === 'domestic') {
    switch (toStatus) {
      case '배송중': // 보내는측: 택배 발송 정보
        return [
          { key: 'carrier', required: true }, // 택배회사
          { key: 'trackingNo', required: true }, // 송장번호
          { key: 'airWaybillFile', required: false }, // 송장내역(선택)
          { key: 'invoiceFile', required: false }, // 거래명세서(선택)
        ]
      // 배송완료: 받는측 수령확인 — 입력 없음
      case '배송완료':
        return []
      default:
        return []
    }
  }
  switch (toStatus) {
    case '선적 요청':
      return [
        { key: 'shipDate', required: true }, // 출고예정일 (협력사)
        { key: 'caseIdRequired', required: false },
        { key: 'invoiceFile', required: true },
      ]
    case '선적':
      return [
        { key: 'shippedAt', required: true }, // 실제 선적일 (관리자)
        { key: 'trackingNo', required: true },
        { key: 'airWaybillFile', required: true }, // AWB(항공운송장) — 관리자가 받아 첨부 (필수)
        { key: 'caseId', required: !!data?.caseIdRequired }, // Case ID 사용 체크 시에만 필수
      ]
    // 국내도착: AWB/Invoice 는 '파일 교체' 영역에서 양쪽이 덮어쓴다. 여기선 상태만 진행.
    case '국내도착':
      return []
    default:
      return []
  }
}

// 국제 기준 기본 라벨.
export const FIELD_LABELS: Record<ProtoFieldKey, string> = {
  shipDate: '출고예정일',
  shippedAt: '선적일',
  caseIdRequired: 'Case ID 사용',
  invoiceFile: 'Invoice',
  trackingNo: 'Tracking No',
  caseId: 'Case ID',
  airWaybillFile: 'Air Waybill',
  carrier: '택배회사',
}

// 모드별 필드 라벨 — 국내는 같은 슬롯을 택배 의미로 표시.
export function fieldLabel(mode: ShipmentMode, key: ProtoFieldKey): string {
  if (mode === 'domestic') {
    switch (key) {
      case 'trackingNo':
        return '송장번호'
      case 'invoiceFile':
        return '거래명세서'
      case 'airWaybillFile':
        return '송장내역'
      case 'carrier':
        return '택배회사'
    }
  }
  return FIELD_LABELS[key]
}

export const FIELD_TYPES: Record<ProtoFieldKey, 'date' | 'text' | 'checkbox' | 'file' | 'carrier'> = {
  shipDate: 'date',
  shippedAt: 'date',
  caseIdRequired: 'checkbox',
  invoiceFile: 'file',
  trackingNo: 'text',
  caseId: 'text',
  airWaybillFile: 'file',
  carrier: 'carrier',
}

// 택배회사 프리셋 — 국내 모드 국가별. datalist 제안용(자유 입력 허용).
export const CARRIERS_BY_COUNTRY: Record<string, string[]> = {
  KR: ['CJ대한통운', '한진택배', '롯데택배', '우체국택배', '로젠택배', '경동택배'],
  CN: ['SF Express(顺丰)', 'ZTO(中通快递)', 'YTO(圆通速递)', 'Yunda(韵达快递)', 'STO(申通快递)', 'JD(京东物流)', 'China Post(中国邮政)'],
}
export function carriersFor(country: string): string[] {
  return CARRIERS_BY_COUNTRY[country] ?? []
}

// 상태 인덱스 (스텝퍼/비교용).
export function statusIndex(mode: ShipmentMode, status: string): number {
  const arr = statusesOf(mode) as readonly string[]
  const i = arr.indexOf(status)
  return i < 0 ? 0 : i
}

// 국제: 국내도착 이후(포함)에는 Air Waybill / Invoice 를 양쪽이 자유롭게 교체할 수 있다.
// 국내는 파일 교체 영역을 쓰지 않는다.
export function canEditArrivalFiles(mode: ShipmentMode, status: string): boolean {
  if (mode === 'domestic') return false
  return statusIndex('international', status) >= statusIndex('international', '국내도착')
}
