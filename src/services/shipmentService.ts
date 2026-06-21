// 선적 진행 API 클라이언트 — 발주서당 N건(항목 단위 분할).
// 백엔드 DTO ↔ 프론트 ProtoData 매핑을 이 계층에서 담당한다.

import moment from 'moment'
import { authFetch } from './fetchService'
import { createDefaultProtoData } from '../views/Shipment.types'
import type { ProtoData, ProtoFile, ProtoRole, ShipmentMode } from '../views/Shipment.types'
import type { PcbPartnerOrderDoc } from '../types/pcbPartnerOrderDoc'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

// ────────────── 보드 타입 ──────────────
export interface BoardItem {
  orderItemId: number
  estimateItemId: number
  partName: string | null
  manufacturerName: string | null
  qty: number | null
  shipmentId: number | null
  shipQty: number | null
}

export interface ShipmentBoard {
  partnerOrderDocumentId: number
  items: BoardItem[]
  shipments: ProtoData[]
}

// ────────────── 백엔드 DTO ──────────────
interface ApiFileRef {
  originFileName: string
  uploadFileName: string
  pathToken: string
  size: number
  uploadedBy: string | null
  uploadedAt: string | null
}

interface ApiHistoryEntry {
  at: string
  by: string
  fromStatus: string
  toStatus: string
  note: string
}

interface ApiProgress {
  id: number | null
  partnerOrderDocumentId: number
  status: string | null
  shipDate: string | null
  shippedAt: string | null
  caseIdRequired: boolean
  caseId: string | null
  shipQty: number | null
  trackingNo: string | null
  carrier: string | null
  mode: string | null
  domesticCountry: string | null
  memo: string | null
  airWaybillFile: ApiFileRef | null
  invoiceFile: ApiFileRef | null
  history: ApiHistoryEntry[] | null
  updatedAt: string | null
  updatedBy: string | null
  assignedItemIds: number[] | null
}

interface ApiProgressUpsert {
  status: string
  shipDate: string | null
  shippedAt: string | null
  caseIdRequired: boolean
  caseId: string | null
  trackingNo: string | null
  carrier: string | null
  memo: string | null
  airWaybillFile: ApiFileRef | null
  invoiceFile: ApiFileRef | null
  history: ApiHistoryEntry[]
  updatedBy: ProtoRole | null
}

// ────────────── 변환 ──────────────
const isoToDateStr = (iso: string | null): string => (iso ? moment(iso).format('YYYY-MM-DD') : '')
const dateStrToIso = (d: string): string | null =>
  d ? new Date(`${d}T00:00:00`).toISOString() : null

const toProtoFile = (ref: ApiFileRef | null): ProtoFile | null => {
  if (!ref) return null
  return {
    name: ref.originFileName,
    size: ref.size,
    at: ref.uploadedAt || '',
    by: (ref.uploadedBy as ProtoRole) || 'PARTNER',
    pathToken: ref.pathToken,
    uploadFileName: ref.uploadFileName,
  }
}

const toApiFile = (f: ProtoFile | null): ApiFileRef | null => {
  if (!f) return null
  return {
    originFileName: f.name,
    uploadFileName: f.uploadFileName,
    pathToken: f.pathToken,
    size: f.size,
    uploadedBy: f.by,
    uploadedAt: f.at || null,
  }
}

const toProtoData = (api: ApiProgress): ProtoData => {
  const mode: ShipmentMode = api.mode === 'domestic' ? 'domestic' : 'international'
  return {
    id: api.id ?? null,
    mode,
    status: api.status || createDefaultProtoData(mode).status,
    shipDate: isoToDateStr(api.shipDate),
    shippedAt: isoToDateStr(api.shippedAt),
    caseIdRequired: !!api.caseIdRequired,
    caseId: api.caseId || '',
    trackingNo: api.trackingNo || '',
    carrier: api.carrier || '',
    domesticCountry: api.domesticCountry || '',
    airWaybillFile: toProtoFile(api.airWaybillFile),
    invoiceFile: toProtoFile(api.invoiceFile),
    memo: api.memo || '',
    history: (api.history || []).map((h) => ({
      at: h.at,
      by: (h.by as ProtoRole) || 'PARTNER',
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      note: h.note,
    })),
    updatedAt: api.updatedAt,
    updatedBy: (api.updatedBy as ProtoRole) || null,
    assignedItemIds: api.assignedItemIds || [],
    shipQty: api.shipQty ?? null,
  }
}

const toUpsertDTO = (d: ProtoData): ApiProgressUpsert => ({
  status: d.status,
  shipDate: dateStrToIso(d.shipDate),
  shippedAt: dateStrToIso(d.shippedAt),
  caseIdRequired: d.caseIdRequired,
  caseId: d.caseId || null,
  trackingNo: d.trackingNo || null,
  carrier: d.carrier || null,
  memo: d.memo || null,
  airWaybillFile: toApiFile(d.airWaybillFile),
  invoiceFile: toApiFile(d.invoiceFile),
  history: d.history,
  updatedBy: d.updatedBy,
})

// ────────────── API ──────────────
const boardUrl = (docId: number) => `${searchServerUrl}/api/spPartnerOrders/${docId}/shipments`
const shipmentUrl = (shipmentId: number) => `${searchServerUrl}/api/spShipments/${shipmentId}`

/** 발주서의 선적 보드(발주항목 + 선적별 진행) 조회. */
export async function getShipmentBoard(docId: number): Promise<ShipmentBoard> {
  const res = await authFetch(boardUrl(docId))
  const json = await res.json()
  // 실패(401/403/500 등)는 빈 보드로 삼키지 않고 에러로 올린다 — '발주 항목 없음'과 구분
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `선적 정보를 불러오지 못했습니다 (HTTP ${res.status})`)
  }
  const data = json.data
  if (!data) return { partnerOrderDocumentId: docId, items: [], shipments: [] }
  return {
    partnerOrderDocumentId: data.partnerOrderDocumentId,
    items: (data.items || []) as BoardItem[],
    shipments: (data.shipments || []).map((s: ApiProgress) => toProtoData(s)),
  }
}

/** 선적 생성 — 선택한 발주항목을 배정한 새 선적. */
export async function createShipment(docId: number, assignedItemIds: number[]): Promise<ProtoData> {
  const res = await authFetch(boardUrl(docId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ assignedItemIds }),
  })
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    throw new Error(json?.message || `선적 생성 실패 (HTTP ${res.status})`)
  }
  return toProtoData(json.data as ApiProgress)
}

/** 선적 진행 저장(배정은 변경 안 함). */
export async function saveShipmentProgress(shipmentId: number, data: ProtoData): Promise<ProtoData> {
  const res = await authFetch(`${shipmentUrl(shipmentId)}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toUpsertDTO(data)),
  })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `저장 실패 (HTTP ${res.status})`)
  }
  return json.data ? toProtoData(json.data as ApiProgress) : data
}

/** 선적 배정 편집 — 항목 집합 재설정(+출고수량). */
export async function reassignShipmentItems(
  shipmentId: number,
  assignedItemIds: number[],
  shipQty?: Record<number, number | null>,
): Promise<ProtoData> {
  const res = await authFetch(`${shipmentUrl(shipmentId)}/items`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ assignedItemIds, shipQty: shipQty ?? null }),
  })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `배정 변경 실패 (HTTP ${res.status})`)
  }
  return toProtoData(json.data as ApiProgress)
}

/** 선적 삭제 — 배정 항목 미배정 복귀. */
export async function deleteShipment(shipmentId: number): Promise<void> {
  const res = await authFetch(shipmentUrl(shipmentId), { method: 'DELETE' })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `삭제 실패 (HTTP ${res.status})`)
  }
}

// PCB 선적은 발주서 단위(per-doc)가 아니라 "선적 그룹" 단위로 진행한다(아래). 기존 per-doc 함수는 제거됨.

// ────────────── 선적 그룹 (여러 발주서 = 여러 견적건을 한 물류 단위로) ──────────────
// 그룹 = (보내는측 sender, 받는측 receiver) leg 를 공유하는 발주서 묶음. 6단계 진행은
// 물리 선적별로 위 saveShipmentProgress 를 그대로 재사용한다.

export interface ShipmentGroup {
  id: number
  orderType: string
  senderMbNo: number
  senderCompanyName: string | null
  senderName: string | null
  receiverMbNo: number // 0 = 관리자
  receiverCompanyName: string | null
  destinationCountry?: string | null // 배송 목적지 국가 (KR/CN/VN), 레거시 그룹은 null
  title: string | null
  memo: string | null
  memberCount: number
  assignedCount: number
  shipmentCount: number
  doneCount: number
  status: string // 미시작/진행중/완료
  itNames: string[] | null
  writeDate: string
  modifyDate: string | null
  myTurn?: boolean // 내 차례 — 이 그룹에 현재 사용자가 진행할 선적 단계가 있음(행 강조)
}

export interface ShipmentGroupBoard {
  group: ShipmentGroup
  docs: PcbPartnerOrderDoc[] // 멤버 발주서 (shipmentId = 배정된 선적 / null = 미배정)
  shipments: ProtoData[] // assignedItemIds = 이 선적에 배정된 발주서 ID
}

const groupBase = `${searchServerUrl}/api/spShipmentGroups`

/** 선적 그룹 목록 (격리: 관리자=받는측0, 협력사=보내는측, 마스터딜러=두 트랙). */
export async function getShipmentGroups(orderType = 'PCB'): Promise<ShipmentGroup[]> {
  const res = await authFetch(`${groupBase}/_search?orderType=${orderType}`)
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `선적 그룹 목록 조회 실패 (HTTP ${res.status})`)
  }
  return (json.data || []) as ShipmentGroup[]
}

/** MD 중계 물류 뷰(읽기전용) — 내가 중개(parent=나)한 발주서가 담긴 그룹들. */
export async function getRelayShipmentGroups(orderType = 'PCB'): Promise<ShipmentGroup[]> {
  const res = await authFetch(`${groupBase}/relay?orderType=${orderType}`)
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `중계 물류 목록 조회 실패 (HTTP ${res.status})`)
  }
  return (json.data || []) as ShipmentGroup[]
}

/** 미배치 풀 — 보내는측이 아직 그룹에 담지 않은 발주서(그룹 생성/추가 후보). */
export async function getShipmentPool(orderType = 'PCB'): Promise<PcbPartnerOrderDoc[]> {
  const res = await authFetch(`${groupBase}/pool?orderType=${orderType}`)
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `미배치 발주서 조회 실패 (HTTP ${res.status})`)
  }
  return (json.data || []) as PcbPartnerOrderDoc[]
}

/** 선적 그룹 생성 — 같은 leg(받는측 동일)의 발주서들을 묶는다. */
export async function createShipmentGroup(
  docIds: number[],
  title?: string | null,
  orderType = 'PCB',
): Promise<ShipmentGroup> {
  const res = await authFetch(groupBase, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderType, docIds, title: title ?? null }),
  })
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    throw new Error(json?.message || `선적 그룹 생성 실패 (HTTP ${res.status})`)
  }
  return json.data as ShipmentGroup
}

/** 그룹 보드 — 그룹 + 멤버 발주서(배정 상태) + 선적별 진행. */
export async function getShipmentGroupBoard(groupId: number): Promise<ShipmentGroupBoard> {
  const res = await authFetch(`${groupBase}/${groupId}`)
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    throw new Error(json?.message || `선적 그룹 정보를 불러오지 못했습니다 (HTTP ${res.status})`)
  }
  const d = json.data
  return {
    group: d.group as ShipmentGroup,
    docs: (d.docs || []) as PcbPartnerOrderDoc[],
    shipments: ((d.shipments || []) as ApiProgress[]).map(toProtoData),
  }
}

/** 그룹에 발주서 추가. */
export async function addGroupOrders(groupId: number, docIds: number[]): Promise<ShipmentGroup> {
  const res = await authFetch(`${groupBase}/${groupId}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docIds }),
  })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `발주서 추가 실패 (HTTP ${res.status})`)
  }
  return json.data as ShipmentGroup
}

/** 그룹에서 발주서 제거 (미배치 풀로 복귀). */
export async function removeGroupOrder(groupId: number, docId: number): Promise<void> {
  const res = await authFetch(`${groupBase}/${groupId}/orders/${docId}`, { method: 'DELETE' })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `발주서 제거 실패 (HTTP ${res.status})`)
  }
}

/** 선적 그룹 삭제 (선적이 없을 때만). */
export async function deleteShipmentGroup(groupId: number): Promise<void> {
  const res = await authFetch(`${groupBase}/${groupId}`, { method: 'DELETE' })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `그룹 삭제 실패 (HTTP ${res.status})`)
  }
}

/** 그룹 안 물리 선적 생성 — 선택한 발주서를 배정한 새 선적('선적 준비'). */
export async function createGroupShipment(groupId: number, docIds: number[]): Promise<ProtoData> {
  const res = await authFetch(`${groupBase}/${groupId}/shipments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docIds }),
  })
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    throw new Error(json?.message || `선적 생성 실패 (HTTP ${res.status})`)
  }
  return toProtoData(json.data as ApiProgress)
}

/** 그룹 선적 배정 편집 — 이 선적의 발주서 집합 재설정(steal-aware). */
export async function reassignGroupShipmentDocs(shipmentId: number, docIds: number[]): Promise<ProtoData> {
  const res = await authFetch(`${groupBase}/shipments/${shipmentId}/docs`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docIds }),
  })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `배정 변경 실패 (HTTP ${res.status})`)
  }
  return toProtoData(json.data as ApiProgress)
}

/** 그룹 선적 삭제 — 배정 발주서 미배정 복귀. */
export async function deleteGroupShipment(shipmentId: number): Promise<void> {
  const res = await authFetch(`${groupBase}/shipments/${shipmentId}`, { method: 'DELETE' })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `선적 삭제 실패 (HTTP ${res.status})`)
  }
}

// ────────────── 상업송장(Commercial Invoice) 생성기 ──────────────
// 선적 1건당 1장. 품목 라인은 그 선적에 배정된 견적건(발주서)에서 자동 조립되고,
// HS CODE·중량·발송인 주소는 사용자가 편집 팝업에서 직접 채운다. 백엔드 SpInvoiceDTO 대응.

export interface InvoiceItem {
  description: string
  hsCode: string
  qty: string // 텍스트 허용("500PCS")
  currency: string
  unitValue: number | null
  totalValue: number | null
}

export interface Invoice {
  shipmentId: number | null
  companyName: string | null // 헤더 SHIPPER 회사명 (it_company_name)
  shipperName: string | null
  shipperAddress: string | null
  shipperTel: string | null
  countryOfOrigin: string | null
  consigneeCompany: string | null
  consigneeContact: string | null
  consigneeAddress: string | null
  consigneeTel: string | null
  consigneeFax: string | null
  consigneeEmail: string | null
  countryOfDestination: string | null
  invoiceNo: string | null
  countryOfManufacture: string | null
  netWeight: string | null
  grossWeight: string | null
  currency: string | null
  invoiceDate: string | null
  items: InvoiceItem[]
  totalValue: number | null
}

/** 인보이스 초안 — 자동 채움(저장본 있으면 그대로). 보내는측 전용. */
export async function getInvoiceDraft(shipmentId: number): Promise<Invoice> {
  const res = await authFetch(`${shipmentUrl(shipmentId)}/invoice/draft`)
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    throw new Error(json?.message || `인보이스 정보를 불러오지 못했습니다 (HTTP ${res.status})`)
  }
  return json.data as Invoice
}

/** 인보이스 편집본 저장(PDF 첨부 등 파일 생성 전 영속화). */
export async function saveInvoiceDraft(shipmentId: number, inv: Invoice): Promise<void> {
  const res = await authFetch(`${shipmentUrl(shipmentId)}/invoice/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(inv),
  })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `인보이스 저장 실패 (HTTP ${res.status})`)
  }
}

/** 인보이스 엑셀(xlsx) 생성 — 편집본 영속화 + 통관 양식 바이트(Blob) 반환. */
export async function renderInvoiceXlsx(shipmentId: number, inv: Invoice): Promise<Blob> {
  const res = await authFetch(`${shipmentUrl(shipmentId)}/invoice/xlsx`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(inv),
  })
  if (!res.ok) {
    let msg = `엑셀 생성 실패 (HTTP ${res.status})`
    try {
      const j = await res.json()
      msg = j?.message || msg
    } catch {
      // 바이너리 응답이면 무시
    }
    throw new Error(msg)
  }
  return res.blob()
}
