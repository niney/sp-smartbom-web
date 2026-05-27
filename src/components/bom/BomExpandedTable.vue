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
  applyPackageSelection,
  isActiveRange,
} from '../../services/priceService'

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const getImageUrl = (item: SpEstimateItemDTO): string | null => {
  const parts = item.analysisMeta.parts
  if (!parts) return null
  if (parts.serviceType === 'samplepcb' && (parts.size === 'AXIAL' || parts.size === 'DIP')) {
    return `${samplepcbUrl}/img/pcb/${parts.size.toLowerCase()}.jpg`
  }
  return parts.photoUrl || null
}

const props = withDefaults(defineProps<{
  pcbItemList: SpEstimateItemDTO[]
  selectedRows: Set<number>
  rfqSelectedRows: Set<number>
  deletedCount: number
  setRowRef: (el: any, index: number) => void
  matchFilter?: 'all' | 'matched' | 'unmatched'
}>(), {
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
  'delete-row': [index: number]
  'restore-all': []
  'open-part-swap': [item: SpEstimateItemDTO, index: number]
  'open-part-rfq': [item: SpEstimateItemDTO, index: number]
  'item-changed': []
  'scroll': []
}>()

const scrollEl = ref<HTMLElement | null>(null)

defineExpose({ scrollEl })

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

// helpers
const getSelectBoxOptions = (item: SpEstimateItemDTO): SelectOption[] => {
  return getPriceOptions(item).map((price, i) => ({
    value: `${i}`,
    label: `${price.pkg} ${getPriceSteps(price)}+`,
    data: price,
  }))
}

const getSelectedPkgIndex = (item: SpEstimateItemDTO): string => {
  if (!item.selectedPrice?.pkg || !item.analysisMeta.parts?.prices) return ''
  const options = getPriceOptions(item)
  const idx = options.findIndex(p => p.pkg === item.selectedPrice?.pkg)
  return idx >= 0 ? `${idx}` : ''
}

const getVisiblePriceSteps = (item: SpEstimateItemDTO) => {
  const parts = item.analysisMeta.parts
  if (!parts?.prices?.length) return []
  const selectedPkg = item.selectedPrice?.pkg
  const price = selectedPkg
    ? parts.prices.find(p => p.pkg === selectedPkg) || parts.prices[0]!
    : parts.prices[0]!
  return (price.priceSteps || []).slice(0, 5)
}

const getVisiblePrice = (item: SpEstimateItemDTO) => {
  const parts = item.analysisMeta.parts
  if (!parts?.prices?.length) return null
  const selectedPkg = item.selectedPrice?.pkg
  return selectedPkg
    ? parts.prices.find(p => p.pkg === selectedPkg) || parts.prices[0]!
    : parts.prices[0]!
}

// handlers
const handleQtyUpdate = (item: SpEstimateItemDTO, qty: number | string) => {
  const numQty = typeof qty === 'string' ? parseInt(qty) : qty
  if (numQty > 0) {
    updateItemQty(item, numQty)
    emit('item-changed')
  }
}

const handlePkgSelect = (item: SpEstimateItemDTO, value: string) => {
  if (!value || !item.analysisMeta.parts?.prices) return
  const prices = getPriceOptions(item)
  const pIdx = parseInt(value)
  if (pIdx >= 0 && pIdx < prices.length) {
    applyPackageSelection(item, prices[pIdx]!)
    emit('item-changed')
  }
}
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
      확장 뷰
    </div>

    <!-- 테이블 -->
    <div
      ref="scrollEl"
      class="overflow-auto flex-1 bom-scroll"
      @scroll="emit('scroll')"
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
            <th class="px-2 text-xs font-medium text-gray-400 uppercase w-14">IMG</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-48">MPN / MANUFACTURER</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase">DESCRIPTION</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-24 min-w-30">INFO</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-16 text-center">QTY</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-36 min-w-40 text-center">UNIT PRICE</th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-44">QUANTITY</th>
            <th class="px-1 text-center w-10">
              <input
                type="checkbox"
                :checked="isAllRfqSelected"
                @change="emit('toggle-rfq-select-all')"
                class="h-3.5 w-3.5 rounded border-gray-300 text-teal-600 focus:ring-teal-500 cursor-pointer dark:border-gray-500 dark:bg-gray-700"
                title="견적요청 전체선택"
              />
            </th>
            <th class="px-3 text-xs font-medium text-gray-400 uppercase w-20">OPERATION</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(item, index) in pcbItemList"
            v-show="!item.analysisMeta.deleted && passesMatchFilter(item)"
            :key="index"
            :ref="(el: any) => setRowRef(el, index)"
            class="group border-b border-gray-100 dark:border-gray-700/60 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] align-top"
          >
            <!-- 체크박스 -->
            <td class="px-2 text-center pt-3">
              <input
                type="checkbox"
                class="custom-checkbox"
                :checked="selectedRows.has(index)"
                :disabled="item.analysisMeta.isPcb !== true"
                @change="emit('toggle-select', index)"
              />
            </td>

            <!-- 이미지 -->
            <td class="px-2 py-2.5">
              <div class="w-16 h-16 rounded overflow-hidden flex items-center justify-center bg-gray-100 dark:bg-gray-700">
                <img
                  v-if="getImageUrl(item)"
                  :src="getImageUrl(item)!"
                  :alt="item.analysisMeta.parts?.partName || ''"
                  class="max-w-full max-h-full object-contain"
                />
                <span v-else class="text-[9px] text-gray-400 text-center leading-tight">No<br/>Image</span>
              </div>
            </td>

            <!-- MPN / MANUFACTURER / SUPPLIER -->
            <td class="px-3 py-2.5">
              <template v-if="item.analysisMeta.parts">
                <div class="text-gray-900 dark:text-white font-medium leading-snug">{{ item.analysisMeta.parts.partName }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                  {{ item.analysisMeta.parts.manufacturerName }}
                  <template v-if="item.analysisMeta.parts.serviceType">
                    <span class="text-gray-300 dark:text-gray-600 mx-0.5">/</span>
                    {{ item.analysisMeta.parts.serviceType }}
                  </template>
                </div>
                <a
                  v-if="item.analysisMeta.parts.datasheetUrl"
                  :href="item.analysisMeta.parts.datasheetUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-0.5 mt-0.5 text-[11px] no-underline transition-colors text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300"
                  @click.stop
                >
                  <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  </svg>
                  Datasheet
                </a>
              </template>
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- DESCRIPTION -->
            <td class="px-3 py-2.5">
              <span v-if="item.pcbPart?.description" class="text-gray-600 dark:text-gray-300 text-xs leading-relaxed line-clamp-3">
                {{ item.pcbPart.description }}
              </span>
              <span v-else-if="item.analysisMeta.parts?.description" class="text-gray-600 dark:text-gray-300 text-xs leading-relaxed line-clamp-3">
                {{ (item.analysisMeta.parts as any).description }}
              </span>
              <span v-else class="text-gray-400">-</span>
            </td>

            <!-- INFO (단가, MOQ, 재고) -->
            <td class="px-3 py-2.5">
              <template v-if="item.selectedPrice">
                <div class="flex flex-col gap-0.5 text-xs text-gray-500 dark:text-gray-400">
                  <span>단가: <span class="text-gray-700 dark:text-gray-300 font-medium">{{ formatPrice(item.selectedPrice.unitPrice) }}원</span></span>
                  <span>합계: <span class="text-gray-700 dark:text-gray-300 font-medium">{{ formatPrice(item.selectedPrice.unitPrice * item.selectedPrice.qty) }}원</span></span>
                  <span>MOQ: {{ item.selectedPrice.moq }}</span>
                  <span>재고: {{ item.selectedPrice.stock }}</span>
                </div>
              </template>
              <span v-else class="text-gray-400 text-xs">-</span>
            </td>

            <!-- QTY -->
            <td class="px-3 py-2.5 text-gray-700 dark:text-gray-300 text-right">
              {{ item.selectedPrice?.qty || item.analysisMeta.qty || 1 }}
            </td>

            <!-- UNIT PRICE (가격구간, 최대 5줄) -->
            <td class="px-3 py-2.5 text-right">
              <template v-if="item.analysisMeta.parts?.prices?.length">
                <div class="space-y-0.5">
                  <div
                    v-for="(step, sIdx) in getVisiblePriceSteps(item)"
                    :key="sIdx"
                    class="grid grid-cols-2 text-xs whitespace-nowrap"
                    :class="isActiveRange(item, getVisiblePrice(item)!, step)
                      ? 'text-blue-600 dark:text-blue-400 font-medium'
                      : 'text-gray-500 dark:text-gray-400'"
                  >
                    <span class="text-right pr-1.5">{{ step.breakQuantity }}+</span>
                    <span class="text-right">{{ formatPrice(step.unitPrice) }}원</span>
                  </div>
                </div>
              </template>
              <span v-else class="text-gray-400 text-xs">-</span>
            </td>

            <!-- QUANTITY (패키지, 수량, 단가, MOQ, 재고 세로 배치) -->
            <td class="px-3 py-2.5" @click.stop>
              <template v-if="item.analysisMeta.isPcb && item.analysisMeta.parts?.prices?.length">
                <div class="flex flex-col gap-1.5">
                  <SelectBox
                    :options="getSelectBoxOptions(item)"
                    :model-value="getSelectedPkgIndex(item)"
                    :show-empty-option="true"
                    empty-option-label="패키지 선택"
                    @update:model-value="handlePkgSelect(item, $event)"
                  />
                  <NumberInput
                    :model-value="item.selectedPrice?.qty || ''"
                    placeholder="수량"
                    :min="1"
                    @update:model-value="handleQtyUpdate(item, $event)"
                  />
                </div>
              </template>
              <span v-else class="text-gray-400 text-xs">-</span>
            </td>

            <!-- RFQ 체크박스 -->
            <td class="px-1 text-center pt-3" @click.stop>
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

            <!-- OPERATION (세로 배치) -->
            <td class="px-3 py-2.5" @click.stop>
              <div class="flex flex-col gap-1">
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
      </table>
    </div>
  </div>
</template>
