// ──────────────────────────────────────────────────────────────────────────
// 선적 진행 목업 (프론트 전용 프로토타입)
//
// ⚠ 백엔드 미연동. 모든 상태는 localStorage 에만 저장된다.
// 같은 브라우저에서 관리자 ↔ 협력사 번갈아 로그인하며 "주고받는 척" 하는 데모용.
// 데이터는 발주서(partnerOrderDocumentId) 단위로 저장하므로,
// 로그인 사용자(역할)가 바뀌어도 같은 발주서를 열면 동일한 진행 상태를 본다.
// ──────────────────────────────────────────────────────────────────────────

export type ProtoRole = 'ADMIN' | 'PARTNER'

// 파일 첨부 목업 — 실제 업로드 없이 파일명/크기만 보관한다.
export interface ProtoFile {
  name: string
  size: number
  at: string // ISO — 첨부 시각
  by: ProtoRole // 첨부 주체
}

export interface ProtoHistoryEntry {
  at: string // ISO
  by: ProtoRole
  fromStatus: string
  toStatus: string
  note: string
}

export interface ProtoData {
  status: string
  shipDate: string // 출고예정일 (협력사, 선적 요청 시)
  shippedAt: string // 실제 선적일 (관리자, 선적 확정 시)
  caseIdRequired: boolean // Case ID 필요 체크 (협력사)
  caseId: string // Case ID 값 (관리자)
  trackingNo: string // Tracking No (관리자)
  airWaybillFile: ProtoFile | null // Air Waybill (국내도착부터 협력사·관리자 둘 다)
  invoiceFile: ProtoFile | null // Invoice (협력사 → 국내도착부터 둘 다)
  memo: string // 메모 (둘 다 항상)
  history: ProtoHistoryEntry[]
  updatedAt: string | null
  updatedBy: ProtoRole | null
}

// 진행 단계 (순서대로)
export const PROTO_STATUSES = [
  '선적 준비',
  '선적 요청',
  '선적',
  '국내도착',
  '통관',
  '완료',
] as const

export const PROTO_DEFAULT_STATUS = '선적 준비'

export function createDefaultProtoData(): ProtoData {
  return {
    status: PROTO_DEFAULT_STATUS,
    shipDate: '',
    shippedAt: '',
    caseIdRequired: false,
    caseId: '',
    trackingNo: '',
    airWaybillFile: null,
    invoiceFile: null,
    memo: '',
    history: [],
    updatedAt: null,
    updatedBy: null,
  }
}

// 현재 상태에서 진행할 다음 상태. (항상 '선적' 단계를 거치는 선형 흐름)
export function nextStatusOf(current: string, _data: ProtoData): string | null {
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
export function actorForStatus(status: string): ProtoRole | null {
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

export interface TransitionField {
  key: ProtoFieldKey
  required: boolean
}

// 각 전이에서 채우는 필드.
export function fieldsForTransition(
  toStatus: string | null,
  data?: ProtoData,
): TransitionField[] {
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

export const FIELD_LABELS: Record<ProtoFieldKey, string> = {
  shipDate: '출고예정일',
  shippedAt: '선적일',
  caseIdRequired: 'Case ID 사용',
  invoiceFile: 'Invoice',
  trackingNo: 'Tracking No',
  caseId: 'Case ID',
  airWaybillFile: 'Air Waybill',
}

export const FIELD_TYPES: Record<ProtoFieldKey, 'date' | 'text' | 'checkbox' | 'file'> = {
  shipDate: 'date',
  shippedAt: 'date',
  caseIdRequired: 'checkbox',
  invoiceFile: 'file',
  trackingNo: 'text',
  caseId: 'text',
  airWaybillFile: 'file',
}

// 상태 인덱스 (스텝퍼/비교용). '선적' 을 건너뛴 경우에도 순서 비교는 전체 배열 기준.
export function statusIndex(status: string): number {
  const i = (PROTO_STATUSES as readonly string[]).indexOf(status)
  return i < 0 ? 0 : i
}

// 국내도착 이후(포함)에는 Air Waybill / Invoice 를 양쪽이 자유롭게 교체할 수 있다.
export function canEditArrivalFiles(status: string): boolean {
  return statusIndex(status) >= statusIndex('국내도착')
}

const STORAGE_PREFIX = 'sp-shipment-proto:v1:'

export function protoStorageKey(partnerOrderDocId: number): string {
  return `${STORAGE_PREFIX}${partnerOrderDocId}`
}

export function loadProtoData(partnerOrderDocId: number): ProtoData {
  try {
    const raw = localStorage.getItem(protoStorageKey(partnerOrderDocId))
    if (!raw) return createDefaultProtoData()
    const parsed = JSON.parse(raw) as Partial<ProtoData>
    return { ...createDefaultProtoData(), ...parsed }
  } catch {
    return createDefaultProtoData()
  }
}

export function saveProtoData(partnerOrderDocId: number, data: ProtoData): void {
  try {
    localStorage.setItem(protoStorageKey(partnerOrderDocId), JSON.stringify(data))
  } catch (e) {
    console.error('[ShipmentProto] localStorage 저장 실패', e)
  }
}

export function clearProtoData(partnerOrderDocId: number): void {
  try {
    localStorage.removeItem(protoStorageKey(partnerOrderDocId))
  } catch (e) {
    console.error('[ShipmentProto] localStorage 삭제 실패', e)
  }
}
