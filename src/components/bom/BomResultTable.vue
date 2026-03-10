<script setup lang="ts">
import { ref } from 'vue'
import type { PcbItem } from '../../types/bom'
import BomItemDetail from './BomItemDetail.vue'

defineProps<{
  pcbItemList: PcbItem[]
  expandedRows: Set<number>
  setRowRef: (el: any, index: number) => void
  setExpandRef: (el: any, index: number) => void
}>()

const emit = defineEmits<{
  'toggle-row': [index: number]
  'item-changed': []
  scroll: []
}>()

const scrollEl = ref<HTMLElement | null>(null)

const getDesignator = (item: PcbItem): string => {
  return item.referencePrefix || item.number?.[0] || '-'
}

defineExpose({ scrollEl })
</script>

<template>
  <div class="flex flex-col min-w-0">
    <div class="px-4 py-2 text-xs font-medium text-gray-500 bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
      매칭 결과
    </div>
    <div
      ref="scrollEl"
      class="overflow-auto flex-1"
      @scroll="emit('scroll')"
    >
      <table class="w-full text-[13px] text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 sticky top-0">
          <tr>
            <th class="px-4 py-2 font-medium w-12"></th>
            <th class="px-4 py-2 font-medium w-14">LINE</th>
            <th class="px-4 py-2 font-medium w-28">DESIGNATOR</th>
            <th class="px-4 py-2 font-medium w-14 text-right">QTY</th>
            <th class="px-4 py-2 font-medium">MPN / MANUFACTURER</th>
            <th class="px-4 py-2 font-medium w-24">MATCH</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <template v-for="(item, index) in pcbItemList" :key="index">
            <tr
              :ref="(el) => setRowRef(el, index)"
              class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800 cursor-pointer"
              @click="emit('toggle-row', index)"
            >
              <td class="px-4 py-2 text-gray-400">
                <svg
                  class="h-3 w-3 transition-transform"
                  :class="{ 'rotate-90': expandedRows.has(index) }"
                  fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </td>
              <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>
              <td class="px-4 py-2 text-gray-900 font-medium dark:text-white">{{ getDesignator(item) }}</td>
              <td class="px-4 py-2 text-gray-700 text-right dark:text-gray-300">{{ item.isPcb ? (item.qty || 1) : '-' }}</td>
              <td class="px-4 py-2">
                <div v-if="item.parts">
                  <p class="text-gray-900 dark:text-white">{{ item.parts.partName }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">{{ item.parts.manufacturerName }}</p>
                </div>
                <div v-else-if="item.isPcb" class="text-gray-400">—</div>
              </td>
              <td class="px-4 py-2">
                <template v-if="item.isPcb">
                  <span
                    v-if="item.parts"
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                  >Found</span>
                  <span
                    v-else
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                  >Not Found</span>
                </template>
              </td>
            </tr>
            <!-- 확장 상세 -->
            <tr
              v-if="expandedRows.has(index)"
              :ref="(el) => setExpandRef(el, index)"
            >
              <td colspan="6" class="!p-0 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                <BomItemDetail
                  :item="item"
                  @item-changed="emit('item-changed')"
                />
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>
