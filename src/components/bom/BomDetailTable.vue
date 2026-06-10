<script setup lang="ts">
import { ref, computed } from 'vue'
import type { SpEstimateItemDTO } from '../../types/bom'
import type { SelectOption } from '../ui/SelectBox.vue'
import SelectBox from '../ui/SelectBox.vue'
import NumberInput from '../ui/NumberInput.vue'
import {
  formatPrice,
  getPriceOptions,
  getPriceSteps,
  updateItemQty,
  getCostPrice,
  getSalePrice,
  getCustomerUnitPrice,
  getMarginRate,
  applyPriceOverride,
  applyPackageSelection,
  applyItemMarginRate,
  getQuantityMultiplier,
  getSetAwarePrice,
  getSetAwareSalePrice,
} from '../../services/priceService'

const props = withDefaults(defineProps<{
  pcbItemList: SpEstimateItemDTO[]
  selectedRows: Set<number>
  rfqSelectedRows: Set<number>
  globalMarginRate?: number
  setQuantity?: number
  spareQuantity?: number
  deletedCount: number
  mode?: 'estimate' | 'purchase'
  ordered?: boolean
  matchFilter?: 'all' | 'matched' | 'unmatched'
}>(), {
  mode: 'estimate',
  ordered: false,
  matchFilter: 'all',
})

const passesMatchFilter = (item: SpEstimateItemDTO): boolean => {
  if (props.matchFilter === 'all') return true
  if (!item.analysisMeta.isPcb) return true
  const isMatched = !!item.analysisMeta.parts
  return props.matchFilter === 'matched' ? isMatched : !isMatched
}

const emit = defineEmits<{
  'toggle-select': [index: number]
  'toggle-select-all': []
  'toggle-rfq-select': [index: number]
  'toggle-rfq-select-all': []
  'update-qty': [index: number]
  'update-price-override': [index: number]
  'reset-price-override': [index: number]
  'update-margin-rate': [index: number]
  'reset-margin-rate': [index: number]
  'update-package': [index: number]
  'delete-row': [index: number]
  'restore-all': []
  'open-part-swap': [item: SpEstimateItemDTO, index: number]
  'open-part-rfq': [item: SpEstimateItemDTO, index: number]
  'request-partner-release': [item: SpEstimateItemDTO]
  'item-changed': []
}>()

const scrollEl = ref<HTMLElement | null>(null)

// 편집 상태
const editingPriceIndex = ref<number | null>(null)
const editingMarginIndex = ref<number | null>(null)

// 전체 선택
const isAllSelected = computed(() => {
  let pcbCount = 0
  let selectedCount = 0
  for (let i = 0; i < props.pcbItemList.length; i++) {
    const item = props.pcbItemList[i]!
    if (item.analysisMeta.isPcb && !item.analysisMeta.deleted && passesMatchFilter(item)) {
      pcbCount++
      if (props.selectedRows.has(i)) selectedCount++
    }
  }
  return pcbCount > 0 && pcbCount === selectedCount
})

const isAllRfqSelected = computed(() => {
  let pcbCount = 0
  let selectedCount = 0
  for (let i = 0; i < props.pcbItemList.length; i++) {
    const item = props.pcbItemList[i]!
    if (item.analysisMeta.isPcb && !item.analysisMeta.deleted && !!item.analysisMeta.parts && passesMatchFilter(item)) {
      pcbCount++
      if (props.rfqSelectedRows.has(i)) selectedCount++
    }
  }
  return pcbCount > 0 && pcbCount === selectedCount
})

// 행별 computed helpers
const getDesignator = (item: SpEstimateItemDTO): string =>
  item.analysisMeta.referencePrefix || item.analysisMeta.number?.[0] || '-'

const getSelectBoxOptions = (item: SpEstimateItemDTO): SelectOption[] => {
  const options: SelectOption[] = getPriceOptions(item).map((price, i) => ({
    value: `${i}`,
    label: `${price.pkg} ${getPriceSteps(price)}+`,
    data: price,
  }))
  const selectedPkg = item.selectedPrice?.pkg
  if (selectedPkg && !getPriceOptions(item).some(p => p.pkg === selectedPkg)) {
    const qty = item.selectedPrice?.breakQuantity || item.selectedPrice?.qty || 1
    options.push({
      value: `custom:${selectedPkg}`,
      label: `${selectedPkg} ${qty}+`,
    })
  }
  return options
}

const getSelectedPkgIndex = (item: SpEstimateItemDTO): string => {
  if (!item.selectedPrice?.pkg || !item.analysisMeta.parts?.prices) return ''
  const options = getPriceOptions(item)
  const idx = options.findIndex(p => p.pkg === item.selectedPrice?.pkg)
  if (idx >= 0) return `${idx}`
  return `custom:${item.selectedPrice.pkg}`
}

const getMarginColorClass = (item: SpEstimateItemDTO): string => {
  const rate = getMarginRate(item, props.globalMarginRate)
  if (rate < 0) return 'text-red-500'
  if (rate < 10) return 'text-red-400'
  if (rate < 20) return 'text-amber-400'
  return 'text-emerald-400'
}

// 소계: 세트수량 반영 — 하단 요약(totalAmount)과 동일한 set-aware 로직을 공유해 소계 합 = 총액이 성립한다.
// purchase 모드는 세트수량 입력 자체가 없으므로 기존(selectedPrice.qty) 기준 유지.
const isSetAware = computed(() => props.mode !== 'purchase')

const getNeededQty = (item: SpEstimateItemDTO): number =>
  (item.analysisMeta.qty || 1) * getQuantityMultiplier(props.setQuantity, props.spareQuantity)

const isSetAffected = (item: SpEstimateItemDTO): boolean =>
  isSetAware.value && !!item.selectedPrice && getNeededQty(item) > item.selectedPrice.qty

const getRowSubtotal = (item: SpEstimateItemDTO): number => {
  if (!item.selectedPrice) return 0
  if (!isSetAware.value) return Math.round(getSalePrice(item, props.globalMarginRate) * item.selectedPrice.qty)
  const { qty } = getSetAwarePrice(item, props.setQuantity, props.spareQuantity)
  const sale = getSetAwareSalePrice(item, props.setQuantity, props.spareQuantity, props.globalMarginRate)
  return Math.round(sale * qty)
}

const getLegacyRowSubtotal = (item: SpEstimateItemDTO): number =>
  item.selectedPrice ? Math.round(getSalePrice(item, props.globalMarginRate) * item.selectedPrice.qty) : 0

const getSetSubtotalTooltip = (item: SpEstimateItemDTO): string => {
  if (!item.selectedPrice) return ''
  const bomQty = item.analysisMeta.qty || 1
  const { unitPrice, qty } = getSetAwarePrice(item, props.setQuantity, props.spareQuantity)
  const lines = [`BOM ${bomQty}개 × (세트 ${props.setQuantity ?? 1} + 예비 ${props.spareQuantity ?? 0}) = ${getNeededQty(item)}개`]
  if (unitPrice !== item.selectedPrice.unitPrice) {
    lines.push(`단가 ${item.selectedPrice.unitPrice} → ${unitPrice}원 (가격구간 변경)`)
  } else {
    lines.push(`구매수량 ${qty}개 × 단가 ${unitPrice}원`)
  }
  return lines.join('\n')
}

// 선택 행 기준 소계 합계 (BomReview.totalAmount와 동일 누적 방식 — 행별 반올림 없이 합산 후 반올림)
const subtotalSum = computed(() => {
  let sum = 0
  props.pcbItemList.forEach((item, idx) => {
    if (!props.selectedRows.has(idx) || !item.selectedPrice) return
    const { qty } = getSetAwarePrice(item, props.setQuantity, props.spareQuantity)
    const sale = getSetAwareSalePrice(item, props.setQuantity, props.spareQuantity, props.globalMarginRate)
    sum += sale * qty
  })
  return Math.round(sum)
})

// SUPPLIER 컬럼: 선정 협력사명(member.mb2) > 라이브 선정 임시 이름(partnerName) > 부품 출처(serviceType)
// 게이트는 상위에서 처리됨 — 발주는 effectiveItems가 selectedPartnerEstimateItemDetail에 order detail을 합성, 검토는 레거시 detail.
const supplierLabel = (item: SpEstimateItemDTO): string => {
  const detail = item.selectedPartnerEstimateItemDetail
  return detail?.member?.mb2 ?? detail?.partnerName ?? item.analysisMeta.parts?.serviceType ?? ''
}

// 핸들러
const isPartnerLocked = (item: SpEstimateItemDTO): boolean => {
  if (item.selectedPartnerEstimateItemDetail) {
    emit('request-partner-release', item)
    return true
  }
  return false
}

const handleQtyUpdate = (item: SpEstimateItemDTO, index: number, qty: number | string) => {
  if (isPartnerLocked(item)) return
  const numQty = typeof qty === 'string' ? parseInt(qty) : qty
  if (numQty <= 0) return

  const multiplier = (props.setQuantity ?? 1) + (props.spareQuantity ?? 0)
  const bomQty = item.analysisMeta.qty || 1
  const neededQty = bomQty * multiplier

  if (numQty < neededQty) {
    const newBomQty = Math.max(1, Math.floor(numQty / multiplier))
    if (!confirm(`BOM 필요수량(${neededQty})보다 적습니다.\nBOM 수량이 ${bomQty} → ${newBomQty}로 변경됩니다.\n계속하시겠습니까?`)) return
    item.analysisMeta.qty = newBomQty
  }

  updateItemQty(item, numQty)
  emit('update-qty', index)
  emit('item-changed')
}

const handlePkgSelect = (item: SpEstimateItemDTO, index: number, value: string) => {
  if (isPartnerLocked(item)) return
  if (!value || value.startsWith('custom:') || !item.analysisMeta.parts?.prices) return
  const prices = getPriceOptions(item)
  const pIdx = parseInt(value)
  if (pIdx >= 0 && pIdx < prices.length) {
    applyPackageSelection(item, prices[pIdx]!)
    emit('update-package', index)
    emit('item-changed')
  }
}

const confirmPriceEdit = (item: SpEstimateItemDTO, index: number, event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  const cost = getCostPrice(item)
  if (value > 0 && value !== cost) {
    applyPriceOverride(item, value)
    emit('update-price-override', index)
    emit('item-changed')
  }
  editingPriceIndex.value = null
}

const confirmMarginEdit = (item: SpEstimateItemDTO, index: number, event: Event) => {
  const val = (event.target as HTMLInputElement).value
  if (val === '') {
    editingMarginIndex.value = null
    return
  }
  const rate = Number(val)
  if (!isNaN(rate)) {
    applyItemMarginRate(item, rate)
    emit('update-margin-rate', index)
    emit('item-changed')
  }
  editingMarginIndex.value = null
}

const handleResetPriceOverride = (item: SpEstimateItemDTO, index: number) => {
  item.analysisMeta.priceOverride = undefined
  emit('reset-price-override', index)
  emit('item-changed')
}

const handleResetMarginRate = (item: SpEstimateItemDTO, index: number) => {
  item.itemMarginRate = undefined
  emit('reset-margin-rate', index)
  emit('item-changed')
}

defineExpose({ scrollEl })
</script>

<template>
  <div class="flex-1 flex flex-col min-w-0">
    <!-- 삭제 복원 바 -->
    <div
      v-if="deletedCount > 0"
      class="flex items-center gap-3 px-4 py-2 mx-3 mt-2 rounded-lg text-[13px]
        bg-rose-50 border border-rose-200 text-rose-600
        dark:bg-rose-500/[0.08] dark:border-rose-500/15 dark:text-rose-300"
    >
      <svg class="w-3.5 h-3.5 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
      </svg>
      <span>삭제된 {{ deletedCount }}건</span>
      <button
        class="ml-auto text-xs px-2.5 py-1 rounded border transition-colors cursor-pointer
          bg-white border-rose-300 text-rose-600 hover:bg-rose-50
          dark:bg-transparent dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/20"
        @click="emit('restore-all')"
      >
        <svg class="w-3 h-3 inline mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
        </svg>
        전체 복원
      </button>
    </div>

    <!-- 헤더 -->
    <div class="h-8 flex items-center px-3 text-[13px] font-medium text-gray-400 border-b border-gray-200/60 dark:border-gray-700/60 shrink-0">
      상세 뷰
    </div>

    <!-- 테이블 -->
    <div
      ref="scrollEl"
      class="overflow-auto flex-1 bom-scroll"
    >
      <table class="w-full text-sm text-left border-collapse">
        <thead class="sticky top-0 z-10">
          <tr class="h-[44px] bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
            <th class="px-2 w-10 text-center">
              <input
                type="checkbox"
                class="custom-checkbox"
                :checked="isAllSelected"
                @change="emit('toggle-select-all')"
              />
            </th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-14">LINE</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase">DESIGNATOR</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-16">QTY</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase">MPN</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase">MANUFACTURER</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-20">SUPPLIER</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-36">PKG</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-14">MOQ</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase text-right w-20">공급가</th>
            <th v-if="mode !== 'purchase'" class="px-3 text-xs font-medium text-gray-400 uppercase text-right w-20">마진율</th>
            <th v-if="mode !== 'purchase'" class="px-3 text-xs font-medium text-gray-400 uppercase text-right w-24">판매가</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase text-right w-24">소계</th>
            <th v-if="ordered" class="px-3 text-xs font-medium text-gray-400 uppercase text-right w-24">참고단가</th>
            <th v-if="ordered" class="px-3 text-xs font-medium text-gray-400 uppercase text-right w-24">고객단가</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-24">MATCH</th>
            <th class="px-1 text-center w-10">
              <input
                type="checkbox"
                :checked="isAllRfqSelected"
                @change="emit('toggle-rfq-select-all')"
                class="h-3.5 w-3.5 rounded border-gray-300 text-teal-600 focus:ring-teal-500 cursor-pointer dark:border-gray-500 dark:bg-gray-700"
                title="견적요청 전체선택"
              />
            </th>
            <th class="px-3 w-28"></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(item, index) in pcbItemList"
            v-show="!item.analysisMeta.deleted && passesMatchFilter(item)"
            :key="index"
            class="group h-[52px] border-b border-gray-100 dark:border-gray-700/60 hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
          >
            <!-- 체크박스 -->
            <td class="px-2 text-center">
              <input
                type="checkbox"
                class="custom-checkbox"
                :checked="selectedRows.has(index)"
                :disabled="item.analysisMeta.isPcb !== true"
                @change="emit('toggle-select', index)"
              />
            </td>

            <!-- LINE -->
            <td class="px-3 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>

            <!-- DESIGNATOR -->
            <td class="px-3 text-gray-900 font-medium dark:text-white">{{ getDesignator(item) }}</td>

            <!-- QTY -->
            <td class="px-3" @click.stop>
              <NumberInput
                v-if="item.analysisMeta.isPcb && item.analysisMeta.parts"
                :model-value="item.selectedPrice?.qty || item.analysisMeta.qty || 1"
                :min="1"
                @update:model-value="handleQtyUpdate(item, index, $event)"
              />
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- MPN -->
            <td class="px-3">
              <span v-if="item.analysisMeta.parts" class="text-gray-900 dark:text-white">{{ item.analysisMeta.parts.partName }}</span>
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- MANUFACTURER -->
            <td class="px-3">
              <span v-if="item.analysisMeta.parts" class="text-gray-500 dark:text-gray-400">{{ item.analysisMeta.parts.manufacturerName }}</span>
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- SUPPLIER: 선정 협력사명(member.mb2) > partnerName > 부품 출처(serviceType) -->
            <td class="px-3">
              <span v-if="supplierLabel(item)" class="text-gray-500 dark:text-gray-400">{{ supplierLabel(item) }}</span>
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- PKG -->
            <td class="px-3" @click.stop>
              <SelectBox
                v-if="item.analysisMeta.parts?.prices?.length"
                :options="getSelectBoxOptions(item)"
                :model-value="getSelectedPkgIndex(item)"
                :show-empty-option="true"
                empty-option-label="선택"
                @update:model-value="handlePkgSelect(item, index, $event)"
              />
              <span v-else-if="item.analysisMeta.parts?.partsPackaging" class="text-gray-500 dark:text-gray-400">
                {{ item.analysisMeta.parts.partsPackaging }}
              </span>
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- MOQ -->
            <td class="px-3 text-gray-700 dark:text-gray-300">
              <template v-if="item.analysisMeta.isPcb && item.selectedPrice">{{ item.selectedPrice.moq }}</template>
              <template v-else-if="item.analysisMeta.parts?.moq">{{ item.analysisMeta.parts.moq }}</template>
              <template v-else>-</template>
            </td>

            <!-- 공급가 -->
            <td class="px-3 text-right tabular-nums" :class="item.selectedPartnerEstimateItemDetail?.selectedPrice
              ? (item.savedPrice?.unitPrice !== item.selectedPartnerEstimateItemDetail.selectedPrice.unitPrice ? 'text-amber-600 dark:text-amber-400' : 'text-teal-600 dark:text-teal-400')
              : 'text-gray-700 dark:text-gray-300'">
              <template v-if="item.analysisMeta.isPcb && getCostPrice(item) > 0">
                {{ formatPrice(getCostPrice(item)) }}
                <div v-if="item.selectedPartnerEstimateItemDetail?.selectedPrice" class="text-[10px] truncate max-w-24"
                  :class="item.savedPrice?.unitPrice !== item.selectedPartnerEstimateItemDetail.selectedPrice.unitPrice ? 'text-amber-500 dark:text-amber-400/70' : 'text-teal-500 dark:text-teal-400/70'">
                  {{ item.savedPrice?.unitPrice !== item.selectedPartnerEstimateItemDetail.selectedPrice.unitPrice ? '협력사 가격 (미저장)' : '협력사 가격' }}
                </div>
              </template>
              <template v-else>-</template>
            </td>

            <!-- 마진율 -->
            <td v-if="mode !== 'purchase'" class="px-3 text-right tabular-nums" @click.stop>
              <template v-if="item.analysisMeta.isPcb && getCostPrice(item) > 0">
                <!-- 편집 모드 -->
                <div v-if="editingMarginIndex === index" class="flex items-center justify-end gap-1">
                  <input
                    type="number"
                    class="w-16 px-1.5 py-0.5 text-sm text-right rounded border outline-none
                      bg-amber-50 border-amber-300 text-gray-800 focus:border-amber-500
                      dark:bg-amber-500/10 dark:border-amber-500/40 dark:text-gray-200 dark:focus:border-amber-400"
                    :value="item.itemMarginRate ?? (globalMarginRate || 0)"
                    step="0.1"
                    @keyup.enter="confirmMarginEdit(item, index, $event)"
                    @keyup.escape="editingMarginIndex = null"
                    @blur="confirmMarginEdit(item, index, $event)"
                  />
                  <span class="text-[10px] text-gray-400 dark:text-gray-500">%</span>
                </div>
                <!-- 개별 마진율 적용 -->
                <div v-else-if="item.itemMarginRate != null" class="flex items-center justify-end gap-1.5">
                  <button
                    class="p-0 border-0 bg-transparent cursor-pointer opacity-40 hover:opacity-100 transition-opacity text-gray-500 dark:text-gray-400"
                    title="마진율 되돌리기"
                    @click="handleResetMarginRate(item, index)"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
                    </svg>
                  </button>
                  <span
                    class="cursor-pointer font-medium text-amber-600 dark:text-amber-400"
                    @click="editingMarginIndex = index"
                  >{{ getMarginRate(item, globalMarginRate).toFixed(1) }}%</span>
                </div>
                <!-- priceOverride 또는 전체 마진율 -->
                <div v-else-if="item.analysisMeta.priceOverride || globalMarginRate" class="flex items-center justify-end gap-1.5">
                  <button
                    class="p-0 border-0 bg-transparent cursor-pointer opacity-0 group-hover:opacity-40 hover:!opacity-100 transition-opacity text-gray-500 dark:text-gray-400"
                    title="마진율 수정"
                    @click="editingMarginIndex = index"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z" />
                    </svg>
                  </button>
                  <span :class="getMarginColorClass(item)">{{ getMarginRate(item, globalMarginRate).toFixed(1) }}%</span>
                </div>
                <!-- 기본 (마진 없음) -->
                <div v-else class="flex items-center justify-end gap-1.5">
                  <button
                    class="p-0 border-0 bg-transparent cursor-pointer opacity-0 group-hover:opacity-40 hover:!opacity-100 transition-opacity text-gray-500 dark:text-gray-400"
                    title="마진율 수정"
                    @click="editingMarginIndex = index"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z" />
                    </svg>
                  </button>
                  <span class="text-gray-400 dark:text-gray-500">0.0%</span>
                </div>
              </template>
              <template v-else>-</template>
            </td>

            <!-- 판매가 -->
            <td v-if="mode !== 'purchase'" class="px-3 text-right" @click.stop>
              <template v-if="item.analysisMeta.isPcb && getCostPrice(item) > 0">
                <!-- 편집 모드 -->
                <div v-if="editingPriceIndex === index" class="flex items-center justify-end gap-1">
                  <input
                    type="number"
                    class="w-20 px-1.5 py-0.5 text-sm text-right rounded border outline-none
                      bg-amber-50 border-amber-300 text-gray-800 focus:border-amber-500
                      dark:bg-amber-500/10 dark:border-amber-500/40 dark:text-gray-200 dark:focus:border-amber-400"
                    :value="item.analysisMeta.priceOverride?.unitPrice ?? getCostPrice(item)"
                    min="0"
                    @keyup.enter="confirmPriceEdit(item, index, $event)"
                    @keyup.escape="editingPriceIndex = null"
                    @blur="confirmPriceEdit(item, index, $event)"
                  />
                </div>
                <!-- 오버라이드 적용 -->
                <div v-else-if="item.analysisMeta.priceOverride" class="flex items-center justify-end gap-1.5">
                  <button
                    class="p-0 border-0 bg-transparent cursor-pointer opacity-40 hover:opacity-100 transition-opacity text-gray-500 dark:text-gray-400"
                    title="공급가로 되돌리기"
                    @click="handleResetPriceOverride(item, index)"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
                    </svg>
                  </button>
                  <span
                    class="tabular-nums font-medium cursor-pointer text-amber-600 dark:text-amber-400"
                    @click="editingPriceIndex = index"
                  >{{ formatPrice(item.analysisMeta.priceOverride.unitPrice) }}</span>
                </div>
                <!-- 전체 마진율 적용 -->
                <div v-else-if="globalMarginRate" class="flex items-center justify-end gap-1.5">
                  <button
                    class="p-0 border-0 bg-transparent cursor-pointer opacity-0 group-hover:opacity-40 hover:!opacity-100 transition-opacity text-gray-500 dark:text-gray-400"
                    title="판매가 수정"
                    @click="editingPriceIndex = index"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z" />
                    </svg>
                  </button>
                  <span class="tabular-nums font-medium text-amber-500 dark:text-amber-400/70">
                    {{ formatPrice(Math.round(getSalePrice(item, globalMarginRate))) }}
                  </span>
                </div>
                <!-- 기본 (공급가 동일) -->
                <div v-else class="flex items-center justify-end gap-1.5">
                  <button
                    class="p-0 border-0 bg-transparent cursor-pointer opacity-0 group-hover:opacity-40 hover:!opacity-100 transition-opacity text-gray-500 dark:text-gray-400"
                    title="판매가 수정"
                    @click="editingPriceIndex = index"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z" />
                    </svg>
                  </button>
                  <span class="tabular-nums text-gray-700 dark:text-gray-300">
                    {{ formatPrice(getCostPrice(item)) }}
                  </span>
                </div>
              </template>
              <template v-else>-</template>
            </td>

            <!-- 소계 (세트수량 반영) -->
            <td class="px-3 text-right tabular-nums">
              <template v-if="item.analysisMeta.isPcb && item.selectedPrice">
                <template v-if="isSetAffected(item)">
                  <span
                    class="font-medium text-indigo-600 dark:text-indigo-400"
                    :title="getSetSubtotalTooltip(item)"
                  >{{ formatPrice(getRowSubtotal(item)) }}</span>
                  <div class="text-[10px] text-gray-400 dark:text-gray-500 line-through">
                    {{ formatPrice(getLegacyRowSubtotal(item)) }}
                  </div>
                  <div v-if="item.selectedPartnerEstimateItemDetail" class="text-[10px] text-rose-500 dark:text-rose-400">
                    협력사 견적수량 초과
                  </div>
                </template>
                <span v-else class="font-medium text-gray-800 dark:text-gray-200">
                  {{ formatPrice(getRowSubtotal(item)) }}
                </span>
              </template>
              <template v-else>-</template>
            </td>

            <!-- 참고단가 -->
            <td v-if="ordered" class="px-3 text-right tabular-nums">
              <template v-if="item.confirmedPrice">
                <span class="font-medium text-indigo-600 dark:text-indigo-400">
                  {{ formatPrice(item.confirmedPrice.unitPrice) }}
                </span>
              </template>
              <template v-else>-</template>
            </td>

            <!-- 고객단가 (판매가 > 개별마진 > 전체마진 > 참고단가) -->
            <td v-if="ordered" class="px-3 text-right tabular-nums">
              <template v-if="item.confirmedPrice && item.confirmedPrice.unitPrice > 0">
                <span class="font-medium text-emerald-600 dark:text-emerald-400">
                  {{ formatPrice(Math.round(getCustomerUnitPrice(item, globalMarginRate))) }}
                </span>
              </template>
              <template v-else>-</template>
            </td>

            <!-- MATCH -->
            <td class="px-3">
              <template v-if="item.analysisMeta.isPcb">
                <span
                  v-if="item.analysisMeta.parts"
                  class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                >Found</span>
                <span
                  v-else
                  class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                >Not Found</span>
              </template>
            </td>

            <!-- 견적요청 체크박스 -->
            <td class="px-1 text-center" @click.stop>
              <input
                v-if="item.analysisMeta.isPcb"
                type="checkbox"
                :checked="rfqSelectedRows.has(index)"
                :disabled="!item.analysisMeta.parts"
                :title="item.analysisMeta.parts ? '' : '매칭된 부품(Found)만 RFQ 요청 가능'"
                @change="emit('toggle-rfq-select', index)"
                class="h-3.5 w-3.5 rounded border-gray-300 text-teal-600 focus:ring-teal-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-500 dark:bg-gray-700"
              />
            </td>

            <!-- 액션 -->
            <td class="px-3" @click.stop>
              <div class="flex gap-1">
                <button
                  v-if="item.analysisMeta.isPcb"
                  class="text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer
                    border-teal-300 text-teal-600 hover:border-teal-500 hover:text-teal-700 hover:bg-teal-50
                    dark:border-teal-600 dark:text-teal-400 dark:hover:border-teal-400 dark:hover:text-teal-300 dark:hover:bg-teal-500/10"
                  @click="emit('open-part-rfq', item, index)"
                >
                  RFQ
                </button>
                <button
                  v-if="item.analysisMeta.isPcb"
                  class="text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer
                    border-gray-300 text-gray-500 hover:border-indigo-500 hover:text-indigo-500
                    dark:border-gray-600 dark:text-gray-400 dark:hover:border-indigo-400 dark:hover:text-indigo-400"
                  @click="emit('open-part-swap', item, index)"
                >
                  변경
                </button>
                <button
                  class="text-xs px-2 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer
                    border-gray-300 text-gray-500 hover:border-red-500 hover:text-red-500
                    dark:border-gray-600 dark:text-gray-400 dark:hover:border-red-400 dark:hover:text-red-400"
                  @click="emit('delete-row', index)"
                >
                  삭제
                </button>
              </div>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="isSetAware && subtotalSum > 0" class="sticky bottom-0 z-10">
          <tr class="h-[40px] bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700">
            <td colspan="12" class="px-3 text-right text-xs font-medium text-gray-400 uppercase">
              선택 항목 소계 합계
            </td>
            <td class="px-3 text-right tabular-nums font-semibold text-gray-800 dark:text-gray-200">
              {{ formatPrice(subtotalSum) }}
            </td>
            <td :colspan="ordered ? 5 : 3"></td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>
</template>
