// PCB 발주서 EQ 승인 워크플로 — 백엔드 SpPcbPartnerOrderDocumentService 의 상태 전이와 동기화.
// 발주접수 → EQ승인요청 → EQ완료 → 생산시작 → 생산완료. 이후 물류/선적은 별도로 진행(막지 않음).
// 역할: RECEIVER(수주자=발주서 mb_no)가 EQ 올림/생산, ORDERER(발주자=관리자/MD재발주)가 승인/반려.
// 마스터딜러는 발주서마다 역할이 갈린다(수주 트랙=RECEIVER, 재발주 트랙=ORDERER).

export type EqRole = 'RECEIVER' | 'ORDERER'

export const EQ_STATUSES = ['발주접수', 'EQ승인요청', 'EQ완료', '생산시작', '생산완료'] as const

export interface EqAction {
  actor: EqRole
  endpoint: string // POST /api/spPcbPartnerOrderDocs/{id}/{endpoint}
  label: string
  to: string
  reject?: { endpoint: string; to: string; label: string }
  needsEqFiles?: boolean // 발주접수→EQ승인요청 만 EQ/Working 첨부 슬롯
}

// 현재 상태에서 진행 가능한 정방향 액션. null = 종료(생산완료).
export function eqActionFor(status: string): EqAction | null {
  switch (status) {
    case '발주접수':
      return { actor: 'RECEIVER', endpoint: 'eq-request', label: 'EQ 승인요청', to: 'EQ승인요청', needsEqFiles: true }
    case 'EQ승인요청':
      return {
        actor: 'ORDERER',
        endpoint: 'eq-approve',
        label: 'EQ 승인',
        to: 'EQ완료',
        reject: { endpoint: 'eq-reject', to: '발주접수', label: '반려' },
      }
    case 'EQ완료':
      return { actor: 'RECEIVER', endpoint: 'production-start', label: '생산 시작', to: '생산시작' }
    case '생산시작':
      return { actor: 'RECEIVER', endpoint: 'production-complete', label: '생산 완료', to: '생산완료' }
    default:
      return null
  }
}

export function eqStatusIndex(status: string): number {
  const i = (EQ_STATUSES as readonly string[]).indexOf(status)
  return i < 0 ? 0 : i
}

// 한 칸 되돌리기(revert) — 현재 상태를 직전으로. actor = 그 상태로 진입시킨 전이의 주체(되돌릴 수 있는 사람).
export interface EqRevert {
  actor: EqRole
  to: string
  label: string
}
export function eqRevertFor(status: string): EqRevert | null {
  switch (status) {
    case 'EQ승인요청':
      return { actor: 'RECEIVER', to: '발주접수', label: 'EQ 요청 취소' }
    case 'EQ완료':
      return { actor: 'ORDERER', to: 'EQ승인요청', label: '승인 취소' }
    case '생산시작':
      return { actor: 'RECEIVER', to: 'EQ완료', label: '생산시작 취소' }
    case '생산완료':
      return { actor: 'RECEIVER', to: '생산시작', label: '생산완료 취소' }
    default:
      return null
  }
}

export const EQ_ROLE_LABEL: Record<EqRole, string> = {
  RECEIVER: '수주 협력사',
  ORDERER: '관리자', // 승인자는 항상 루트 관리자 (마스터딜러 경유 포함)
}
