/**
 * 상태 문자열에 따른 Tailwind badge 클래스를 반환한다.
 * 프로젝트 전역에서 상태 뱃지 색상을 통일하기 위한 유틸리티.
 */
const STATUS_MAP: [RegExp, string][] = [
  // A/S — 재생산불가(빨강) / 재생산가능(초록) / 접수(하늘). 재발주진행은 아래 /진행/ 으로 파랑.
  [/재생산불가/, 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'],
  [/재생산가능/, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'],
  [/^접수$/, 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400'],

  // 취소 / 반려 / 환불 — 빨강 (부정적 종료를 가장 먼저 매칭)
  [/취소|반려|환불/, 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'],

  // 완료 — 초록
  [/^완료$/, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'],

  // 발주 확정 — 초록
  [/발주 확정/, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'],

  // 견적완료 / 협력사 견적완료 — 보라
  [/견적완료/, 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400'],

  // 배송 중 — 남색
  [/배송/, 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400'],

  // 입금 — 남색
  [/입금/, 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400'],

  // 발주 (확정 아닌 단순 발주) — 파랑
  [/발주/, 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'],

  // 협력사 견적요청 / 견적요청 — 파랑
  [/견적요청/, 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'],

  // 협력사 견적접수 / 견적접수 — 하늘
  [/견적접수/, 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400'],

  // 준비 — 노랑
  [/준비/, 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'],

  // 진행 — 파랑
  [/진행/, 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'],
]

const DEFAULT_STYLE = 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'

export function statusStyle(status: string | null | undefined): string {
  if (!status) return DEFAULT_STYLE
  for (const [pattern, style] of STATUS_MAP) {
    if (pattern.test(status)) return style
  }
  return DEFAULT_STYLE
}
