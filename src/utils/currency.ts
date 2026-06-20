// PCB 다중통화 표시 공용 헬퍼.
// 정본(저장/정산)은 항상 주화폐(USD/KRW). 부화폐(위안화 CNY)는 입력/표시 보조 레이어.
// 표시는 "주화폐 정본 (부화폐 병기)" 형태 — 예: "$1,000.00 (¥7,200)".

export type CurrencyCode = 'KRW' | 'USD' | 'CNY'

/** 통화 기호 (KRW 는 관례상 '원' 접미사를 쓰므로 여기선 prefix 기호만 — ₩ 은 미사용) */
export const currencySymbol = (c?: string | null): string =>
  c === 'USD' ? '$' : c === 'CNY' ? '¥' : '₩'

/** USD 금액 — 소수점 2자리 고정 ($12.50) */
export const formatUsd = (n: number): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** CNY(위안화) 금액 — 소수점 최대 2자리(정수면 정수로, ¥7,200 / ¥7,200.5) */
export const formatCny = (n: number): string =>
  n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** KRW 금액 — 정수 (1,350) */
export const formatKrw = (n: number): string => n.toLocaleString('ko-KR')

/**
 * 주화폐 정본 금액 텍스트.
 * USD 면 원본 달러($12.50), 그 외(KRW)는 환산가 원(1,350원).
 * USD 견적은 선정 전 krw 가 null 이므로 original(달러)로 표시한다.
 */
export const mainMoneyText = (
  currency: string | null | undefined,
  original: number | null | undefined,
  krw: number | null | undefined,
): string => {
  if (currency === 'USD') {
    return original != null ? '$' + formatUsd(original) : '-'
  }
  if (krw != null) return formatKrw(krw) + '원'
  return original != null ? formatKrw(Math.round(original)) + '원' : '-'
}

/** 부화폐 병기 접미사 — 부화폐(위안화)로 입력된 건이면 " (¥7,200)", 아니면 빈 문자열. */
export const subMoneySuffix = (
  subCurrency: string | null | undefined,
  subOriginal: number | null | undefined,
): string =>
  subCurrency === 'CNY' && subOriginal != null ? ' (¥' + formatCny(subOriginal) + ')' : ''

/** "주화폐 정본 (부화폐 병기)" 전체 텍스트. */
export const moneyWithSub = (
  currency: string | null | undefined,
  original: number | null | undefined,
  krw: number | null | undefined,
  subCurrency: string | null | undefined,
  subOriginal: number | null | undefined,
): string => mainMoneyText(currency, original, krw) + subMoneySuffix(subCurrency, subOriginal)
