// 외부 공급사(Mouser/DigiKey 등) 발주 미리보기·실주문 API 클라이언트.
// 백엔드: POST /api/spPartnerOrders/{podId}/external/preview|submit
// 공급사별 응답(Mouser=data.Order / DigiKey=data.LineItems)을 공급사 무관 공통 형태로 정규화한다.

import { authFetch } from './fetchService'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

/** 공급사 무관 발주 라인 1건. */
export interface ExternalLine {
  partNumber?: string
  quantity?: number
  available?: number | null // 재고 (Mouser=ATS / DigiKey=미제공 null)
  unitPrice?: number
  extendedPrice?: number
  backorder?: boolean
}

/** 공급사 무관 미리보기 결과. */
export interface ExternalPreview {
  supplier: string // 'Mouser' | 'DigiKey'
  currency?: string
  total?: number
  lines: ExternalLine[]
  shipping?: { primary?: string; secondary?: string }
  payment?: string
  note?: string
  errors?: string[]
}

export interface ExternalPreviewResult {
  result: boolean
  message?: string
  preview?: ExternalPreview
}

export interface ExternalSubmitResult {
  result: boolean
  message?: string
  orderNo?: string
  singleUseUrl?: string // DigiKey third-party: 사용자가 열어 myLists 에 담는 1회용 URL
  cartKey?: string // Mouser: 우리 계정에 생성된 카트 식별자
  cartUrl?: string // Mouser: 로그인 후 카트를 여는 mouser.com URL
}

interface RawResult {
  result: boolean
  message?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any
}

/** 외부 공급사 발주 미리보기 (실주문 없음). 공급사 응답을 공통 형태로 정규화해 반환. */
export async function externalOrderPreview(podId: number, env?: string): Promise<ExternalPreviewResult> {
  const q = env ? `?env=${encodeURIComponent(env)}` : ''
  const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/${podId}/external/preview${q}`, {
    method: 'POST',
  })
  const json: RawResult = await res.json()
  if (!json.result || !json.data) return { result: !!json.result, message: json.message }
  return { result: true, preview: normalizePreview(json.data) }
}

/** 외부 공급사 실주문 (멱등: 이미 주문번호 있으면 백엔드가 차단). */
export async function externalOrderSubmit(podId: number, env?: string): Promise<ExternalSubmitResult> {
  const q = env ? `?env=${encodeURIComponent(env)}` : ''
  const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/${podId}/external/submit${q}`, {
    method: 'POST',
  })
  const json: RawResult = await res.json()
  if (!json.result || !json.data) return { result: !!json.result, message: json.message }
  return {
    result: true,
    orderNo: extractOrderNo(json.data),
    singleUseUrl: json.data.SingleUseUrl,
    cartKey: json.data.CartKey,
    cartUrl: json.data.CartUrl,
  }
}

/** 공급사 원본 응답 → 공통 ExternalPreview. data.Order 존재면 Mouser, 아니면 DigiKey(LineItems). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizePreview(data: any): ExternalPreview {
  if (data.Order) {
    const o = data.Order
    return {
      supplier: 'Mouser',
      currency: o.CurrencyCode,
      total: o.OrderTotal,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      lines: (o.OrderLines || []).map((l: any) => ({
        partNumber: l.MouserPartNumber,
        quantity: l.Quantity,
        available: l.MouserATS ?? null,
        unitPrice: l.UnitPrice,
        extendedPrice: l.ExtendedPrice,
        // 자체합계 미리보기엔 재고(MouserATS)가 없으므로 백오더로 오인하지 않는다.
        backorder: l.MouserATS != null && l.MouserATS < (l.Quantity ?? 0),
      })),
      shipping: { primary: o.ShippingMethod?.PrimaryMethod, secondary: o.ShippingMethod?.SecondaryMethod },
      payment: o.PaymentMethod?.Name,
      note: o.Note,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      errors: (o.Errors || []).map((e: any) => e.Message).filter(Boolean),
    }
  }
  return {
    supplier: 'DigiKey',
    currency: data.Currency,
    total: data.Total,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    lines: (data.LineItems || []).map((l: any) => ({
      partNumber: l.DigiKeyPartNumber,
      quantity: l.RequestedQuantity,
      available: null,
      unitPrice: l.UnitPrice,
      extendedPrice: l.ExtendedPrice,
      backorder: false,
    })),
    note: data.Note,
  }
}

/** 공급사 원본 응답 → 주문번호. Mouser: Order.WebOrderNumber/SalesOrderNumber/OrderID, DigiKey: SalesOrderId. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractOrderNo(data: any): string {
  if (data.Order) {
    const o = data.Order
    const no = o.WebOrderNumber ?? o.SalesOrderNumber ?? o.OrderID
    return no != null ? String(no) : ''
  }
  if (data.SalesOrderId != null) return String(data.SalesOrderId)
  return ''
}
