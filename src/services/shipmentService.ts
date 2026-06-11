// 선적 진행 API 클라이언트 — 발주서당 N건(항목 단위 분할).
// 백엔드 DTO ↔ 프론트 ProtoData 매핑을 이 계층에서 담당한다.

import moment from 'moment'
import { authFetch } from './fetchService'
import { createDefaultProtoData } from '../views/Shipment.types'
import type { ProtoData, ProtoFile, ProtoRole } from '../views/Shipment.types'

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

const toProtoData = (api: ApiProgress): ProtoData => ({
  id: api.id ?? null,
  status: api.status || createDefaultProtoData().status,
  shipDate: isoToDateStr(api.shipDate),
  shippedAt: isoToDateStr(api.shippedAt),
  caseIdRequired: !!api.caseIdRequired,
  caseId: api.caseId || '',
  trackingNo: api.trackingNo || '',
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
})

const toUpsertDTO = (d: ProtoData): ApiProgressUpsert => ({
  status: d.status,
  shipDate: dateStrToIso(d.shipDate),
  shippedAt: dateStrToIso(d.shippedAt),
  caseIdRequired: d.caseIdRequired,
  caseId: d.caseId || null,
  trackingNo: d.trackingNo || null,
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

// ────────────── PCB 발주서 선적 (항목 배정 없는 단순형) ──────────────
const pcbBoardUrl = (docId: number) => `${searchServerUrl}/api/spPcbPartnerOrderDocs/${docId}/shipments`

/** PCB 발주서의 선적 목록 조회 — 항목 배정 없이 선적 카드만. 진행 저장/삭제는 기존 API 공용. */
export async function getPcbShipmentBoard(docId: number): Promise<ProtoData[]> {
  const res = await authFetch(pcbBoardUrl(docId))
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `선적 정보를 불러오지 못했습니다 (HTTP ${res.status})`)
  }
  return ((json.data || []) as ApiProgress[]).map(toProtoData)
}

/** PCB 선적 생성 — 출고수량(선택)은 분할 선적 기록용. */
export async function createPcbShipment(docId: number, shipQty?: number | null): Promise<ProtoData> {
  const res = await authFetch(pcbBoardUrl(docId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shipQty: shipQty ?? null }),
  })
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    throw new Error(json?.message || `선적 생성 실패 (HTTP ${res.status})`)
  }
  return toProtoData(json.data as ApiProgress)
}
