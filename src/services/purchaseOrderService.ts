// 외부 공급사(Mouser 등) 발주 실행 API 클라이언트.
// 발주서(POD) 단위로 미리보기(SubmitOrder=false)·실주문(SubmitOrder=true)을 호출한다.
// 백엔드: POST /api/spPartnerOrders/{podId}/external/preview|submit

import { authFetch } from './fetchService'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

/** Mouser createOrder 응답(Order)의 일부 — 미리보기/실주문 공통. */
export interface MouserOrder {
  OrderLines?: Array<{
    MouserPartNumber?: string
    Quantity?: number
    MouserATS?: number
    UnitPrice?: number
    ExtendedPrice?: number
    Errors?: Array<{ Message?: string }>
  }>
  MerchandiseTotal?: number
  OrderTotal?: number
  CurrencyCode?: string
  ShippingMethod?: {
    PrimaryCode?: number
    PrimaryMethod?: string
    SecondaryCode?: number
    SecondaryMethod?: string
    Error?: unknown
  }
  PaymentMethod?: { Name?: string; Error?: unknown }
  Errors?: Array<{ Message?: string }>
  WebOrderNumber?: string | number
  SalesOrderNumber?: string | number
  OrderID?: string | number
  [key: string]: unknown
}

/** 외부 주문 결과 (CCObjectResult<Map>). data.Order 에 Mouser 응답. */
export interface ExternalOrderResult {
  result: boolean
  message?: string
  data?: { Order?: MouserOrder | null } | null
}

/** 외부 공급사 발주 미리보기 (SubmitOrder=false, 실주문 없음). */
export async function externalOrderPreview(podId: number): Promise<ExternalOrderResult> {
  const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/${podId}/external/preview`, {
    method: 'POST',
  })
  return res.json()
}

/** 외부 공급사 실주문 (SubmitOrder=true). 멱등: 이미 주문번호 있으면 백엔드가 차단. */
export async function externalOrderSubmit(podId: number): Promise<ExternalOrderResult> {
  const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/${podId}/external/submit`, {
    method: 'POST',
  })
  return res.json()
}

/** 응답 Order 에서 주문번호 추출 (WebOrderNumber > SalesOrderNumber > OrderID). */
export function extractOrderNo(order: MouserOrder | null | undefined): string {
  if (!order) return ''
  const no = order.WebOrderNumber ?? order.SalesOrderNumber ?? order.OrderID
  return no != null ? String(no) : ''
}
