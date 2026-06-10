import { getQuantityMultiplier } from '../../services/priceService'

// RFQ 상세 ItemDTO(파싱된 객체)와 base 견적 BaseEstimateItem(JSON 문자열) 모두 수용
interface HasAnalysisMeta {
  analysisMeta?: unknown
}

/**
 * BOM 1세트당 필요 수량 (analysisMeta.qty), 없으면 1
 */
export const getBomQty = (item: HasAnalysisMeta): number => {
  let meta = item.analysisMeta
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta) } catch { meta = null }
  }
  return (meta as { qty?: number } | null)?.qty || 1
}

/**
 * 세트수량 반영 필요수량 = BOM수량 × (세트 + 예비)
 */
export const getNeededQty = (item: HasAnalysisMeta, setQuantity?: number | null, spareQuantity?: number | null): number =>
  getBomQty(item) * getQuantityMultiplier(setQuantity ?? undefined, spareQuantity ?? undefined)
