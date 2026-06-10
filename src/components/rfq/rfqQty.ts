import type { ItemDTO } from '../../views/RfqHistory.types'
import { getQuantityMultiplier } from '../../services/priceService'

/**
 * BOM 1세트당 필요 수량 (analysisMeta.qty), 없으면 1
 */
export const getBomQty = (item: ItemDTO): number => {
  const meta = item.analysisMeta as { qty?: number } | null
  return meta?.qty || 1
}

/**
 * 세트수량 반영 필요수량 = BOM수량 × (세트 + 예비)
 */
export const getNeededQty = (item: ItemDTO, setQuantity?: number | null, spareQuantity?: number | null): number =>
  getBomQty(item) * getQuantityMultiplier(setQuantity ?? undefined, spareQuantity ?? undefined)
