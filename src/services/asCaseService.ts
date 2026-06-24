// PCB A/S 재발주 케이스 API 클라이언트.
// 접수(관리자) → 협력사 회신(재생산가능/재생산불가) → 재발주 진행(관리자) 흐름.
// 백엔드 SpPcbAsCaseResource (/api/spPcbAsCases) 대응. 정본 doc/pcb-as-reorder.md.

import { authFetch } from './fetchService'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const base = `${searchServerUrl}/api/spPcbAsCases`

// A/S 상태 상수 (백엔드 SpPcbAsCaseService 와 동기화)
export const AS_STATUS = {
  DRAFT: '작성',       // 관리자 초안(저장만, 관리자만)
  RECEIVED: '접수',    // 전송됨 — MD/협력사 노출, 회신 대기
  ACCEPTED: '재생산가능',
  REJECTED: '재생산불가',
  PROCEEDED: '재발주진행',
} as const

export const AS_CASE_TYPES = ['관리자실수', '제품불량'] as const
export type AsCaseType = (typeof AS_CASE_TYPES)[number]

export const AS_CHARGES = ['유상', '무상'] as const
export type AsChargeType = (typeof AS_CHARGES)[number]
/** 유형별 기본 유상/무상 — 관리자실수=유상, 제품불량=무상. */
export const defaultChargeFor = (caseType: AsCaseType): AsChargeType => (caseType === '제품불량' ? '무상' : '유상')

export interface AsCaseFile {
  id: number
  originFileName: string
  uploadFileName: string
  pathToken: string
  size: number
  fileType?: string | null
}

export interface AsCaseFileUpload {
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType?: string | null
}

export interface AsCase {
  id: number
  itId: string
  reorderRound: number | null // null=미진행(작성/접수), 1..=재발주 진행 시 확정
  caseType: string
  chargeType?: string | null // 유상/무상
  description: string | null
  status: string
  targetMbNo: number
  targetCompanyName: string | null
  targetName: string | null
  parentMbNo: number
  parentCompanyName: string | null
  replyReason: string | null
  createdMbNo: number | null
  writeDate: string
  modifyDate: string | null
  itName: string | null
  file: string | null
  ctQty: number | null
  customerName?: string | null // 주문자(고객)
  orderDate?: string | null // 주문 날짜
  files?: AsCaseFile[]
}

export interface AsCaseCandidate {
  mbNo: number
  companyName: string | null
  name: string | null
  parentMbNo: number
}

export interface CompletedOrder {
  docId: number
  itId: string
  itName: string | null
  file: string | null
  ctQty: number | null
  customerName?: string | null // 주문자(고객)
  orderDate?: string | null // 주문 접수일
  reorderRound: number
  targetMbNo: number
  targetCompanyName: string | null
  targetName: string | null
  parentMbNo: number
  parentCompanyName: string | null
  completedAt: string | null
}

export interface AsCaseCreatePayload {
  itId: string
  targetMbNo: number
  caseType: AsCaseType
  chargeType?: AsChargeType
  description?: string | null
  files?: AsCaseFileUpload[]
}

export interface AsOrderRow {
  itId: string
  itName: string | null
  memberName: string | null // 주문자(고객)
  ctTime: string | null // 주문 날짜
  ctQty: number | null
  orderDocCount: number
  file: string | null
  completed?: boolean // 완료 내역 여부(컴포넌트가 채움)
}

const okJson = async (res: Response, fallback: string) => {
  const json = await res.json()
  if (!res.ok || !json.result) {
    throw new Error(json?.message || `${fallback} (HTTP ${res.status})`)
  }
  return json
}

/** 역할별 A/S 케이스 목록 (관리자=전체, MD=중계 트랙, 협력사=회신 대상). */
export async function listAsCases(): Promise<AsCase[]> {
  const res = await authFetch(base)
  const json = await okJson(res, 'A/S 목록 조회 실패')
  return (json.data || []) as AsCase[]
}

/** A/S 케이스 상세 (첨부 포함). */
export async function getAsCase(id: number): Promise<AsCase> {
  const res = await authFetch(`${base}/${id}`)
  const json = await okJson(res, 'A/S 상세 조회 실패')
  return json.data as AsCase
}

/** A/S 재발주 대상 협력사 후보 (관리자) — it_id 의 실제 생산 협력사. */
export async function getReorderCandidates(itId: string): Promise<AsCaseCandidate[]> {
  const res = await authFetch(`${base}/candidates/${encodeURIComponent(itId)}`)
  const json = await okJson(res, '재발주 대상 조회 실패')
  return (json.data || []) as AsCaseCandidate[]
}

/** 물류/선적이 완료된 견적건 목록 (역할별 격리) — 관리자는 행에서 A/S 접수 진입. */
export async function listCompletedOrders(): Promise<CompletedOrder[]> {
  const res = await authFetch(`${base}/completed`)
  const json = await okJson(res, '완료 내역 조회 실패')
  return (json.data || []) as CompletedOrder[]
}

/** A/S 접수 생성 (관리자). */
export async function createAsCase(payload: AsCaseCreatePayload): Promise<AsCase> {
  const res = await authFetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const json = await okJson(res, 'A/S 접수 실패')
  return json.data as AsCase
}

/** A/S 초안 수정 (관리자, '작성' 상태만). files: 배열=전체 교체(빈 배열=모두 삭제). */
export async function updateAsCase(id: number, payload: AsCaseCreatePayload): Promise<AsCase> {
  const res = await authFetch(`${base}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const json = await okJson(res, 'A/S 수정 실패')
  return json.data as AsCase
}

/** 접수 요청(전송) — 관리자가 초안('작성')을 '접수'로 전환해 MD/협력사에 노출. */
export async function submitAsCase(id: number): Promise<void> {
  const res = await authFetch(`${base}/${id}/submit`, { method: 'POST' })
  await okJson(res, '접수 요청 실패')
}

/** 초안 삭제 (관리자, '작성' 상태만). */
export async function deleteAsCase(id: number): Promise<void> {
  const res = await authFetch(`${base}/${id}`, { method: 'DELETE' })
  await okJson(res, '삭제 실패')
}

/** 주문자(고객명)로 발주된 견적건 검색 — A/S 접수 진입용. g5ShopCarts 검색 재사용(field=mbName). */
export async function searchOrdersByCustomer(q: string): Promise<AsOrderRow[]> {
  const params = new URLSearchParams({ q, field: 'mbName', page: '1', size: '50' })
  const res = await authFetch(`${searchServerUrl}/api/g5ShopCarts/_search?${params}`)
  const json = await res.json()
  if (!json.result) {
    throw new Error(json?.message || '주문 검색에 실패했습니다.')
  }
  const rows = (json.data ?? []) as Array<{
    itId: string; itName: string | null; memberName: string | null; ctTime: string | null
    ctQty: number | null; orderDocCount: number; file: string | null
  }>
  // 발주된 건(orderDocCount>0)만 — 재발주 대상. it_id 중복 제거.
  const seen = new Set<string>()
  return rows
    .filter((r) => (r.orderDocCount ?? 0) > 0)
    .filter((r) => (seen.has(r.itId) ? false : (seen.add(r.itId), true)))
    .map((r) => ({
      itId: r.itId,
      itName: r.itName,
      memberName: r.memberName,
      ctTime: r.ctTime ?? null,
      ctQty: r.ctQty ?? null,
      orderDocCount: r.orderDocCount ?? 0,
      file: r.file,
    }))
}

/** 협력사 회신 — 재생산 가능. */
export async function acceptAsCase(id: number, reason?: string, files?: AsCaseFileUpload[]): Promise<void> {
  const res = await authFetch(`${base}/${id}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: reason ?? null, files: files ?? null }),
  })
  await okJson(res, '회신 실패')
}

/** 협력사 회신 — 재생산 불가. */
export async function rejectAsCase(id: number, reason?: string, files?: AsCaseFileUpload[]): Promise<void> {
  const res = await authFetch(`${base}/${id}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: reason ?? null, files: files ?? null }),
  })
  await okJson(res, '회신 실패')
}

/** 재발주 진행 (관리자) — 회차 발주서 생성. */
export async function proceedAsCase(id: number): Promise<void> {
  const res = await authFetch(`${base}/${id}/proceed`, { method: 'POST' })
  await okJson(res, '재발주 진행 실패')
}
