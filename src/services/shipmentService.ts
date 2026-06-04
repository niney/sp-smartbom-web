// 선적 진행 API 클라이언트 — 발주서당 단일 진행(GET/PUT/DELETE).
// 백엔드 DTO(SpShipmentProgressDTO) ↔ 프론트 ProtoData 매핑을 이 계층에서 담당한다.

import moment from 'moment'
import { authFetch } from './fetchService'
import {
  PROTO_DEFAULT_STATUS,
  createDefaultProtoData,
} from '../views/Shipment.types'
import type { ProtoData, ProtoFile, ProtoRole } from '../views/Shipment.types'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

// ────────────── 백엔드 DTO 형태 ──────────────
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
  trackingNo: string | null
  memo: string | null
  airWaybillFile: ApiFileRef | null
  invoiceFile: ApiFileRef | null
  history: ApiHistoryEntry[] | null
  updatedAt: string | null
  updatedBy: string | null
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

// ────────────── 날짜/파일 변환 ──────────────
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
  status: api.status || PROTO_DEFAULT_STATUS,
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
const progressUrl = (docId: number) => `${searchServerUrl}/api/spPartnerOrders/${docId}/shipment`

/** 발주서의 선적 진행 조회. 없으면 기본(미시작) ProtoData. */
export async function getShipmentProgress(docId: number): Promise<ProtoData> {
  const res = await authFetch(progressUrl(docId))
  const json = await res.json()
  if (!res.ok || !json.result || !json.data) {
    return createDefaultProtoData()
  }
  return toProtoData(json.data as ApiProgress)
}

/** 발주서의 선적 진행 저장(전체 상태 upsert). 저장된 최신 ProtoData 반환. */
export async function saveShipmentProgress(docId: number, data: ProtoData): Promise<ProtoData> {
  const res = await authFetch(progressUrl(docId), {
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

/** 발주서의 선적 진행 초기화(삭제). */
export async function resetShipmentProgress(docId: number): Promise<void> {
  const res = await authFetch(progressUrl(docId), { method: 'DELETE' })
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `초기화 실패 (HTTP ${res.status})`)
  }
}
