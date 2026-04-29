<script setup lang="ts">
import { ref } from 'vue'
import type { SpEstimateItemDTO } from '../../types/bom'

withDefaults(defineProps<{
  pcbItemList: SpEstimateItemDTO[]
  originColumns: number[]
  expandedRows: Set<number>
  setRowRef: (el: any, index: number) => void
  setExpandRef: (el: any, index: number) => void
  matchFilter?: 'all' | 'matched' | 'unmatched'
}>(), {
  matchFilter: 'all',
})

const passesMatchFilter = (item: SpEstimateItemDTO, filter: 'all' | 'matched' | 'unmatched'): boolean => {
  if (filter === 'all') return true
  if (!item.analysisMeta.isPcb) return true
  const isMatched = !!item.analysisMeta.parts
  return filter === 'matched' ? isMatched : !isMatched
}

const emit = defineEmits<{
  'toggle-row': [index: number]
  scroll: []
}>()

const scrollEl = ref<HTMLElement | null>(null)

const getOriginCellValue = (item: SpEstimateItemDTO, colIndex: number): string => {
  return item.analysisMeta.originRowValues?.[colIndex] || ''
}

defineExpose({ scrollEl })
</script>

<template>
  <div class="flex flex-col shrink-0 overflow-hidden">
    <div class="h-8 flex items-center px-3 text-[13px] font-medium text-gray-400 border-b border-gray-200/60 dark:border-gray-700/60 shrink-0">
      원본 데이터
    </div>
    <div
      ref="scrollEl"
      class="overflow-auto flex-1 bom-scroll"
      @scroll="emit('scroll')"
    >
      <table class="w-full text-sm text-left border-collapse">
        <thead class="sticky top-0 z-10">
          <tr class="h-[44px] bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
            <th
              v-for="col in originColumns"
              :key="col"
              class="px-4 text-xs font-medium text-gray-400 uppercase whitespace-nowrap"
            >
              COL {{ col + 1 }}
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(item, index) in pcbItemList" :key="index">
            <tr
              v-show="!item.analysisMeta.deleted && passesMatchFilter(item, matchFilter)"
              :ref="(el) => setRowRef(el, index)"
              class="h-[52px] border-b border-gray-100 dark:border-gray-700/60 cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
              @click="emit('toggle-row', index)"
            >
              <td
                v-for="col in originColumns"
                :key="col"
                class="px-4 text-gray-700 dark:text-gray-300 whitespace-nowrap min-w-[160px]"
              >
                <span
                  class="inline-block max-w-[320px] overflow-hidden text-ellipsis whitespace-nowrap"
                  :title="getOriginCellValue(item, col)"
                >
                  {{ getOriginCellValue(item, col) || '-' }}
                </span>
              </td>
            </tr>
            <tr
              v-if="expandedRows.has(index)"
              v-show="!item.analysisMeta.deleted && passesMatchFilter(item, matchFilter)"
              :ref="(el) => setExpandRef(el, index)"
              class="bg-slate-50 dark:bg-[#141820]"
            >
              <td :colspan="originColumns.length" class="border-b border-gray-200 dark:border-gray-700"></td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
