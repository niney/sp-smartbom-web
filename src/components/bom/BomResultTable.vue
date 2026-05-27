<script setup lang="ts">
import { ref, computed } from 'vue'
import type { SpEstimateItemDTO } from '../../types/bom'
import BomItemDetail from './BomItemDetail.vue'

const props = withDefaults(defineProps<{
  pcbItemList: SpEstimateItemDTO[]
  expandedRows: Set<number>
  selectedRows: Set<number>
  rfqSelectedRows: Set<number>
  setRowRef: (el: any, index: number) => void
  setExpandRef: (el: any, index: number) => void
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
  'toggle-row': [index: number]
  'toggle-select': [index: number]
  'toggle-select-all': []
  'toggle-rfq-select': [index: number]
  'toggle-rfq-select-all': []
  'open-part-swap': [item: SpEstimateItemDTO, index: number]
  'open-part-rfq': [item: SpEstimateItemDTO, index: number]
  'item-changed': []
  scroll: []
}>()

const scrollEl = ref<HTMLElement | null>(null)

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

const getDesignator = (item: SpEstimateItemDTO): string => {
  return item.analysisMeta.referencePrefix || item.analysisMeta.number?.[0] || '-'
}

defineExpose({ scrollEl })
</script>

<template>
  <div class="flex flex-col min-w-0">
    <div class="h-8 flex items-center px-3 text-[13px] font-medium text-gray-400 border-b border-gray-200/60 dark:border-gray-700/60 shrink-0">
      매칭 결과
    </div>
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
            <th class="px-4 w-10 text-center"></th>
            <th class="px-4 text-xs font-medium text-gray-400 uppercase w-14">LINE</th>
            <th class="px-4 text-xs font-medium text-gray-400 uppercase">DESIGNATOR</th>
            <th class="px-4 text-xs font-medium text-gray-400 uppercase w-14">QTY</th>
            <th class="px-4 text-xs font-medium text-gray-400 uppercase">MPN / MANUFACTURER</th>
            <th class="px-4 text-xs font-medium text-gray-400 uppercase w-24">MATCH</th>
            <th class="px-1 text-center w-10">
              <input
                type="checkbox"
                :checked="isAllRfqSelected"
                @change="emit('toggle-rfq-select-all')"
                class="h-3.5 w-3.5 rounded border-gray-300 text-teal-600 focus:ring-teal-500 cursor-pointer dark:border-gray-500 dark:bg-gray-700"
                title="견적요청 전체선택"
              />
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(item, index) in pcbItemList" :key="index">
            <tr
              v-show="!item.analysisMeta.deleted && passesMatchFilter(item)"
              :ref="(el) => setRowRef(el, index)"
              class="h-[52px] border-b border-gray-100 dark:border-gray-700/60 cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
              @click="emit('toggle-row', index)"
            >
              <td class="px-2 text-center" @click.stop>
                <input
                  type="checkbox"
                  class="custom-checkbox"
                  :checked="selectedRows.has(index)"
                  :disabled="item.analysisMeta.isPcb !== true"
                  @change="emit('toggle-select', index)"
                />
              </td>
              <td class="px-4 text-center text-gray-400">
                <svg
                  class="inline-block h-[10px] w-[10px] transition-transform"
                  :class="{ 'rotate-90': expandedRows.has(index) }"
                  fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </td>
              <td class="px-4 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>
              <td class="px-4 text-gray-900 font-medium dark:text-white">{{ getDesignator(item) }}</td>
              <td class="px-4 text-gray-700 dark:text-gray-300">{{ item.analysisMeta.isPcb ? (item.selectedPrice?.qty || item.analysisMeta.qty || 1) : '-' }}</td>
              <td class="px-4">
                <div v-if="item.analysisMeta.parts">
                  <span class="text-gray-900 dark:text-white">{{ item.analysisMeta.parts.partName }}</span>
                  <small class="block mt-1 text-gray-400">{{ item.analysisMeta.parts.manufacturerName }}</small>
                </div>
                <div v-else-if="!item.analysisMeta.isPcb"></div>
                <div v-else class="text-gray-400">
                  —<br /><small>Unknown</small>
                </div>
              </td>
              <td class="px-4">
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
            </tr>
            <!-- 확장 상세 -->
            <tr
              v-if="expandedRows.has(index)"
              v-show="!item.analysisMeta.deleted && passesMatchFilter(item)"
              :ref="(el) => setExpandRef(el, index)"
              class="bg-slate-50 dark:bg-[#141820]"
            >
              <td colspan="7" class="!p-0 border-b border-gray-200 dark:border-gray-700">
                <div class="flex items-start">
                  <BomItemDetail
                    :item="item"
                    class="flex-1"
                    @item-changed="emit('item-changed')"
                  />
                  <div v-if="item.analysisMeta.isPcb" class="shrink-0 p-4 flex flex-col gap-2">
                    <button
                      class="text-xs px-3 py-1.5 rounded border transition-colors whitespace-nowrap cursor-pointer
                        border-teal-300 text-teal-600 hover:border-teal-500 hover:text-teal-700 hover:bg-teal-50
                        dark:border-teal-600 dark:text-teal-400 dark:hover:border-teal-400 dark:hover:text-teal-300 dark:hover:bg-teal-500/10"
                      @click.stop="emit('open-part-rfq', item, index)"
                    >
                      RFQ
                    </button>
                    <button
                      class="text-xs px-3 py-1.5 rounded border transition-colors whitespace-nowrap cursor-pointer
                        border-gray-300 text-gray-500 hover:border-indigo-500 hover:text-indigo-500
                        dark:border-gray-600 dark:text-gray-400 dark:hover:border-indigo-400 dark:hover:text-indigo-400"
                      @click.stop="emit('open-part-swap', item, index)"
                    >
                      변경
                    </button>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
