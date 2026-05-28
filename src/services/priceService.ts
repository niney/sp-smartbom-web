import type { SpEstimateItemDTO, Price, PriceStep, MarginSummary } from '../types/bom'

/**
 * 가격 포맷팅
 */
export const formatPrice = (price: number | null | undefined): string => {
  if (price == null) return '0'
  return price.toLocaleString()
}

/**
 * 패키지 옵션 목록 (Cut Tape 우선)
 */
export const getPriceOptions = (item: SpEstimateItemDTO): Price[] => {
  const prices = item.analysisMeta.parts?.prices || []
  return [...prices].sort((a, b) => {
    const aIsCT = a.pkg?.toLowerCase().includes('cut tape') || a.pkg?.toUpperCase() === 'CT'
    const bIsCT = b.pkg?.toLowerCase().includes('cut tape') || b.pkg?.toUpperCase() === 'CT'
    if (aIsCT && !bIsCT) return -1
    if (!aIsCT && bIsCT) return 1
    return 0
  })
}

/**
 * 가격 단계의 최소 수량 반환
 */
export const getPriceSteps = (price: Price | { breakQuantity?: number }): number => {
  if ('priceSteps' in price) {
    const steps = (price as Price).priceSteps
    if (steps?.length) return steps[0]!.breakQuantity
  }
  return (price as { breakQuantity?: number }).breakQuantity || 1
}

/**
 * 수량에 맞는 가격 단계 찾기
 */
export const findMatchingPriceStep = (item: SpEstimateItemDTO, qty: number): { price: Price; step: PriceStep } | null => {
  const prices = item.analysisMeta.parts?.prices
  if (!prices?.length) return null

  for (const price of prices) {
    if (!price.priceSteps?.length) continue
    const steps = [...price.priceSteps].sort((a, b) => b.breakQuantity - a.breakQuantity)
    for (const step of steps) {
      if (qty >= step.breakQuantity) {
        return { price, step }
      }
    }
  }
  const firstPrice = prices[0]
  if (!firstPrice?.priceSteps?.length) return null
  return { price: firstPrice, step: firstPrice.priceSteps[0]! }
}

/**
 * 선택된 패키지 내에서 수량에 맞는 가격 단계 찾기
 */
const findStepInSelectedPkg = (item: SpEstimateItemDTO, qty: number): { price: Price; step: PriceStep } | null => {
  const selectedPkg = item.selectedPrice?.pkg
  if (!selectedPkg || !item.analysisMeta.parts?.prices?.length) return null

  const price = item.analysisMeta.parts.prices.find(p => p.pkg === selectedPkg)
  if (!price?.priceSteps?.length) return null

  const steps = [...price.priceSteps].sort((a, b) => b.breakQuantity - a.breakQuantity)
  for (const step of steps) {
    if (qty >= step.breakQuantity) {
      return { price, step }
    }
  }
  return { price, step: price.priceSteps[0]! }
}

/**
 * 아이템 수량 업데이트 및 가격 계산
 */
export const updateItemQty = (item: SpEstimateItemDTO, qty: number): void => {
  const prices = item.analysisMeta.parts?.prices
  if (prices?.length) {
    const match =
      (item.selectedPrice?.pkg ? findStepInSelectedPkg(item, qty) : null) ??
      findMatchingPriceStep(item, qty)
    if (match) {
      item.selectedPrice = {
        pkg: match.price.pkg,
        breakQuantity: match.step.breakQuantity,
        unitPrice: match.step.unitPrice,
        qty,
        moq: match.price.moq,
        stock: match.price.stock,
      }
    }
  }
}

/**
 * 패키지 선택 적용
 */
export const applyPackageSelection = (item: SpEstimateItemDTO, price: Price): void => {
  const step = price.priceSteps?.[0]
  const qty = step?.breakQuantity || price.moq || 1
  item.selectedPrice = {
    pkg: price.pkg,
    breakQuantity: qty,
    unitPrice: step?.unitPrice || 0,
    qty,
    moq: price.moq,
    stock: price.stock,
  }
}

/**
 * 활성 가격 범위 확인
 */
export const isActiveRange = (item: SpEstimateItemDTO, price: Price, step: { breakQuantity: number }): boolean => {
  return item.selectedPrice?.pkg === price.pkg &&
    item.selectedPrice?.breakQuantity === step.breakQuantity
}

/**
 * MOQ 미달 확인
 */
export const isUnderMoq = (item: SpEstimateItemDTO): boolean => {
  if (!item.selectedPrice) return false
  return item.selectedPrice.qty < item.selectedPrice.moq
}

/**
 * MOQ 반환
 */
export const getMoq = (item: SpEstimateItemDTO): number => {
  return item.selectedPrice?.moq || 1
}

/**
 * 계산된 총 가격
 */
export const getCalculatedPrice = (item: SpEstimateItemDTO): number => {
  if (!item.selectedPrice) return 0
  return item.selectedPrice.unitPrice * item.selectedPrice.qty
}

/**
 * 원가 (단가)
 */
export const getCostPrice = (item: SpEstimateItemDTO): number => {
  return item.selectedPrice?.unitPrice ?? 0
}

/**
 * 판매가 (단가) - priceOverride > 개별 마진율 > 전체 마진율 > 원가
 */
export const getSalePrice = (item: SpEstimateItemDTO, globalMarginRate?: number): number => {
  if (item.analysisMeta.priceOverride?.unitPrice != null) {
    return item.analysisMeta.priceOverride.unitPrice
  }
  const cost = getCostPrice(item)
  if (item.itemMarginRate != null && cost > 0) {
    return cost * (1 + item.itemMarginRate / 100)
  }
  if (globalMarginRate && cost > 0) {
    return cost * (1 + globalMarginRate / 100)
  }
  return cost
}

/**
 * 고객단가 (참고단가 confirmedPrice base) - priceOverride > itemMarginRate > globalMarginRate > 참고단가
 * 발주 단계에서 참고단가(매입 확정단가)에 마진/판매가를 얹어 고객 판매단가를 계산한다.
 */
export const getCustomerUnitPrice = (item: SpEstimateItemDTO, globalMarginRate?: number): number => {
  if (item.analysisMeta.priceOverride?.unitPrice != null) {
    return item.analysisMeta.priceOverride.unitPrice
  }
  const base = item.confirmedPrice?.unitPrice ?? 0
  if (base <= 0) return base
  const rate = item.itemMarginRate ?? globalMarginRate ?? 0
  return base * (1 + rate / 100)
}

/**
 * 마진율 (%)
 */
export const getMarginRate = (item: SpEstimateItemDTO, globalMarginRate?: number): number => {
  const cost = getCostPrice(item)
  const sale = getSalePrice(item, globalMarginRate)
  if (cost === 0) return 0
  return ((sale - cost) / cost) * 100
}

/**
 * 가격 오버라이드 적용 (개별 마진율 클리어)
 */
export const applyPriceOverride = (item: SpEstimateItemDTO, unitPrice: number): void => {
  item.analysisMeta.priceOverride = { unitPrice, appliedAt: new Date().toISOString() }
  item.itemMarginRate = undefined
}

/**
 * 개별 마진율 적용 (priceOverride 클리어)
 */
export const applyItemMarginRate = (item: SpEstimateItemDTO, rate: number): void => {
  item.itemMarginRate = rate
  item.analysisMeta.priceOverride = undefined
}

/**
 * 총 수량 배수 계산 (세트수량 + 예비수량)
 */
export const getQuantityMultiplier = (setQuantity?: number, spareQuantity?: number): number => {
  return (setQuantity ?? 1) + (spareQuantity ?? 0)
}

/**
 * 아이템의 BOM 수량 (1세트당 필요 수량)
 * analysisMeta.qty가 없으면 1로 fallback
 */
const getBomQty = (item: SpEstimateItemDTO): number => {
  return item.analysisMeta.qty || 1
}

/**
 * 수량 배수 반영 실제 구매수량 계산
 * - 필요 수량 = bomQty × multiplier
 * - 실제 구매수량 = max(필요 수량, 현재 주문 수량)
 */
export const getEffectiveQty = (item: SpEstimateItemDTO, setQuantity?: number, spareQuantity?: number): number => {
  if (!item.selectedPrice) return 0
  const multiplier = getQuantityMultiplier(setQuantity, spareQuantity)
  const neededQty = getBomQty(item) * multiplier
  return Math.max(neededQty, item.selectedPrice.qty)
}

/**
 * 세트수량 고려 아이템 원가 총액 (vueline getSetAwarePrice 동일 로직)
 * - 필요 수량 <= 현재 주문 수량: unitPrice × currentQty
 * - 필요 수량 > 현재 주문 수량: 가격 단계 재계산 후 newUnitPrice × neededQty
 */
export const getSetAwareCostTotal = (item: SpEstimateItemDTO, setQuantity?: number, spareQuantity?: number): number => {
  if (!item.selectedPrice) return 0

  const multiplier = getQuantityMultiplier(setQuantity, spareQuantity)
  const neededQty = getBomQty(item) * multiplier
  const currentQty = item.selectedPrice.qty

  if (neededQty <= currentQty) {
    return item.selectedPrice.unitPrice * currentQty
  }

  const match = item.selectedPrice.pkg
    ? findStepInSelectedPkg(item, neededQty)
    : findMatchingPriceStep(item, neededQty)

  if (match) {
    return match.step.unitPrice * neededQty
  }
  return item.selectedPrice.unitPrice * neededQty
}

/**
 * 세트수량 고려 가격 (unitPrice, qty 분리 반환)
 */
export const getSetAwarePrice = (item: SpEstimateItemDTO, setQuantity?: number, spareQuantity?: number): { unitPrice: number; qty: number } => {
  if (!item.selectedPrice) return { unitPrice: 0, qty: 0 }

  const multiplier = getQuantityMultiplier(setQuantity, spareQuantity)
  const neededQty = getBomQty(item) * multiplier
  const currentQty = item.selectedPrice.qty

  if (neededQty <= currentQty) {
    return { unitPrice: item.selectedPrice.unitPrice, qty: currentQty }
  }

  const match = item.selectedPrice.pkg
    ? findStepInSelectedPkg(item, neededQty)
    : findMatchingPriceStep(item, neededQty)

  if (match) {
    return { unitPrice: match.step.unitPrice, qty: neededQty }
  }
  return { unitPrice: item.selectedPrice.unitPrice, qty: neededQty }
}

/**
 * 수량 배수 고려 판매 단가 (마진 적용)
 */
export const getSetAwareSalePrice = (item: SpEstimateItemDTO, setQuantity?: number, spareQuantity?: number, globalMarginRate?: number): number => {
  const { unitPrice: cost } = getSetAwarePrice(item, setQuantity, spareQuantity)
  if (item.analysisMeta.priceOverride?.unitPrice != null) {
    return item.analysisMeta.priceOverride.unitPrice
  }
  if (item.itemMarginRate != null && cost > 0) {
    return cost * (1 + item.itemMarginRate / 100)
  }
  if (globalMarginRate && cost > 0) {
    return cost * (1 + globalMarginRate / 100)
  }
  return cost
}

/**
 * 선택 항목의 마진 요약
 */
export const calculateMarginSummary = (items: SpEstimateItemDTO[], selectedIndices: Set<number>, globalMarginRate?: number, setQuantity?: number, spareQuantity?: number): MarginSummary => {
  let totalCost = 0
  let totalSale = 0

  items.forEach((item, idx) => {
    if (!selectedIndices.has(idx) || !item.selectedPrice) return
    const { unitPrice: cost, qty } = getSetAwarePrice(item, setQuantity, spareQuantity)
    const sale = getSetAwareSalePrice(item, setQuantity, spareQuantity, globalMarginRate)
    totalCost += cost * qty
    totalSale += sale * qty
  })

  const totalMargin = totalSale - totalCost
  const marginPercent = totalCost > 0 ? (totalMargin / totalCost) * 100 : 0

  return { totalCost: Math.round(totalCost), totalMargin: Math.round(totalMargin), marginPercent }
}
