<script setup lang="ts">
import { ref } from 'vue'
import type { PcbItem } from '../../types/bom'

defineProps<{
  pcbItemList: PcbItem[]
  originColumns: number[]
  expandedRows: Set<number>
  setRowRef: (el: any, index: number) => void
  setExpandRef: (el: any, index: number) => void
}>()

const emit = defineEmits<{
  'toggle-row': [index: number]
  scroll: []
}>()

const scrollEl = ref<HTMLElement | null>(null)

const getOriginCellValue = (item: PcbItem, colIndex: number): string => {
  return item.originRowValues?.[colIndex] || ''
}

defineExpose({ scrollEl })
</script>

<template>
  <div class="flex flex-col shrink-0">
    <div class="px-4 py-2 text-xs font-medium text-gray-500 bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
      원본 데이터
    </div>
    <div
      ref="scrollEl"
      class="overflow-auto flex-1"
      @scroll="emit('scroll')"
    >
      <table class="w-full text-[13px] text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 sticky top-0">
          <tr>
            <th v-for="col in originColumns" :key="col" class="px-3 py-2 font-medium whitespace-nowrap">
              COL {{ col + 1 }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <template v-for="(item, index) in pcbItemList" :key="index">
            <tr
              :ref="(el) => setRowRef(el, index)"
              class="hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
              @click="emit('toggle-row', index)"
            >
              <td
                v-for="col in originColumns"
                :key="col"
                class="px-3 py-2 text-gray-700 dark:text-gray-300 whitespace-nowrap max-w-[150px] truncate"
                :title="getOriginCellValue(item, col)"
              >
                {{ getOriginCellValue(item, col) || '-' }}
              </td>
            </tr>
            <tr
              v-if="expandedRows.has(index)"
              :ref="(el) => setExpandRef(el, index)"
              class="bg-gray-50 dark:bg-gray-800/50"
            >
              <td :colspan="originColumns.length" class="border-b border-gray-200 dark:border-gray-700"></td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
