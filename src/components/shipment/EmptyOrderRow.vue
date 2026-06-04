<script setup lang="ts">
import moment from 'moment'
import { statusStyle } from '../../utils/statusStyle'
import type {
  EmptyOrderRow as EmptyOrderRowType,
  PartnerOrderItem,
} from '../../views/ShipmentTracking.types'

defineProps<{
  row: EmptyOrderRowType
  expanded: boolean
  partnerOrderItems: PartnerOrderItem[]
  itemsLoading: boolean
}>()

const emit = defineEmits<{
  toggle: []
  addShipment: []
  openProto: []
}>()

const formatDate = (d: string | null) => (d ? moment(d).format('YYYY-MM-DD') : '-')
const formatPrice = (p: number | null) =>
  p == null || p === 0 ? '-' : p.toLocaleString() + '원'
</script>

<template>
  <div class="border-b border-gray-100 dark:border-gray-700/60 last:border-b-0">
    <div
      class="flex items-center gap-3 px-4 py-2 hover:bg-gray-50 dark:hover:bg-gray-800/40 cursor-pointer"
      @click="emit('toggle')"
    >
      <svg
        class="h-3.5 w-3.5 text-gray-400 transition-transform shrink-0"
        :class="expanded ? 'rotate-90' : ''"
        fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
      </svg>
      <span class="text-sm text-gray-900 dark:text-white truncate flex-shrink basis-60">
        {{ row.estimate.itName }}
      </span>
      <span class="text-xs text-gray-500 dark:text-gray-400 truncate flex-shrink basis-40">
        {{ row.partnerOrder.partnerName || '-' }}
      </span>
      <span
        v-if="row.partnerOrder.status"
        class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0"
        :class="statusStyle(row.partnerOrder.status)"
      >{{ row.partnerOrder.status }}</span>
      <span class="text-xs text-gray-500 dark:text-gray-400 shrink-0 ml-auto">
        납기 {{ formatDate(row.partnerOrder.deliveryDate) }}
      </span>
      <span class="text-xs text-gray-500 dark:text-gray-400 shrink-0 basis-24 text-right">
        {{ formatPrice(row.partnerOrder.orderPrice) }}
      </span>
    </div>

    <div v-if="expanded" class="px-6 py-3 bg-gray-50 dark:bg-gray-800/40">
      <div class="flex items-center justify-between mb-2">
        <span class="text-xs text-gray-600 dark:text-gray-400">
          항목 ({{ partnerOrderItems.length }}건)
        </span>
        <div class="flex items-center gap-2">
          <button
            class="px-3 py-1 text-xs rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-600/50 dark:text-amber-300 dark:hover:bg-amber-900/20 cursor-pointer"
            @click.stop="emit('openProto')"
          >📦 선적 진행(목업)</button>
          <button
            class="px-3 py-1 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
            @click.stop="emit('addShipment')"
          >+ 선적 추가</button>
        </div>
      </div>
      <div v-if="itemsLoading" class="py-2 text-xs text-center text-gray-400">
        항목 불러오는 중...
      </div>
      <ul
        v-else-if="partnerOrderItems.length > 0"
        class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 divide-y divide-gray-100 dark:divide-gray-700/60"
      >
        <li
          v-for="item in partnerOrderItems"
          :key="item.estimateItemId"
          class="flex items-center gap-3 px-3 py-1.5 text-xs"
        >
          <span class="flex-1 min-w-0 truncate text-gray-900 dark:text-white">
            {{ item.partName || item.pcbPartDocId }}
            <span class="text-gray-400 ml-1">×{{ item.qty }}</span>
          </span>
          <span
            v-if="item.orderStatus"
            class="inline-block rounded-full px-2 py-0.5 text-[10px] bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
          >{{ item.orderStatus }}</span>
        </li>
      </ul>
      <div v-else class="text-xs text-gray-400 py-2">
        발주항목이 없습니다.
      </div>
    </div>
  </div>
</template>
