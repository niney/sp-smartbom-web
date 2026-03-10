import type { PcbItem, Price, PriceStep } from '../types/bom'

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
export const getPriceOptions = (item: PcbItem): Price[] => {
  const prices = item.parts?.prices || []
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
export const findMatchingPriceStep = (item: PcbItem, qty: number): { price: Price; step: PriceStep } | null => {
  const prices = item.parts?.prices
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
const findStepInSelectedPkg = (item: PcbItem, qty: number): { price: Price; step: PriceStep } | null => {
  const selectedPkg = item.selectedPrice?.pkg
  if (!selectedPkg || !item.parts?.prices?.length) return null

  const price = item.parts.prices.find(p => p.pkg === selectedPkg)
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
export const updateItemQty = (item: PcbItem, qty: number): void => {
  const prices = item.parts?.prices
  if (prices?.length) {
    const match = item.selectedPrice?.pkg
      ? findStepInSelectedPkg(item, qty)
      : findMatchingPriceStep(item, qty)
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
export const applyPackageSelection = (item: PcbItem, price: Price): void => {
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
export const isActiveRange = (item: PcbItem, price: Price, step: { breakQuantity: number }): boolean => {
  return item.selectedPrice?.pkg === price.pkg &&
    item.selectedPrice?.breakQuantity === step.breakQuantity
}

/**
 * MOQ 미달 확인
 */
export const isUnderMoq = (item: PcbItem): boolean => {
  if (!item.selectedPrice) return false
  return item.selectedPrice.qty < item.selectedPrice.moq
}

/**
 * MOQ 반환
 */
export const getMoq = (item: PcbItem): number => {
  return item.selectedPrice?.moq || 1
}

/**
 * 계산된 총 가격
 */
export const getCalculatedPrice = (item: PcbItem): number => {
  if (!item.selectedPrice) return 0
  return item.selectedPrice.unitPrice * item.selectedPrice.qty
}
