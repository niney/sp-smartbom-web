// PCB 다중통화 표시 공용 헬퍼 — "링크별 결제 통화" 모델.
// 가격의 정본은 각 행의 결제 통화(currency, 링크별 KRW/USD/CNY). 입력 통화(sub*)는 협력사가
// 결제 통화와 다른 통화로 입력한 원본 — 표시에 "결제금액 (입력원본 병기)"로 덧붙인다.
// 예: 결제 USD + 입력 ¥ → "$1,000.80 (¥7,200)". 결제 CNY → "¥7,200".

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

/** 통화별 금액 포맷 (기호 없이 숫자만). KRW 는 정수, USD/CNY 는 소수점. */
export const formatByCurrency = (n: number, currency?: string | null): string =>
  currency === 'USD' ? formatUsd(n) : currency === 'CNY' ? formatCny(n) : formatKrw(Math.round(n))

/** 통화 + 금액 텍스트 — "$1,000.00" / "¥7,200" / "1,350원". null 이면 '-'. */
export const moneyText = (currency: string | null | undefined, amount: number | null | undefined): string => {
  if (amount == null) return '-'
  if (currency === 'USD') return '$' + formatUsd(amount)
  if (currency === 'CNY') return '¥' + formatCny(amount)
  return formatKrw(Math.round(amount)) + '원'
}

/**
 * 결제 통화 정본 금액 텍스트.
 * USD/CNY 면 원본 금액($/¥), KRW 면 환산가 원. 외화 견적은 선정 전 krw 가 null 이므로 original 로 표시.
 */
export const mainMoneyText = (
  currency: string | null | undefined,
  original: number | null | undefined,
  krw: number | null | undefined,
): string => {
  if (currency === 'USD') return original != null ? '$' + formatUsd(original) : '-'
  if (currency === 'CNY') return original != null ? '¥' + formatCny(original) : '-'
  if (krw != null) return formatKrw(krw) + '원'
  return original != null ? formatKrw(Math.round(original)) + '원' : '-'
}

/**
 * 입력 원본 병기 접미사 — 결제 통화와 다른 통화로 입력한 건이면 " (¥7,200)"/" ($12.50)"/" (1,350원)".
 * 입력 원본이 없으면 빈 문자열.
 */
export const subMoneySuffix = (
  subCurrency: string | null | undefined,
  subOriginal: number | null | undefined,
): string => {
  if (subOriginal == null || !subCurrency) return ''
  return ' (' + moneyText(subCurrency, subOriginal) + ')'
}

/** "결제 정본 (입력원본 병기)" 전체 텍스트. */
export const moneyWithSub = (
  currency: string | null | undefined,
  original: number | null | undefined,
  krw: number | null | undefined,
  subCurrency: string | null | undefined,
  subOriginal: number | null | undefined,
): string => mainMoneyText(currency, original, krw) + subMoneySuffix(subCurrency, subOriginal)
