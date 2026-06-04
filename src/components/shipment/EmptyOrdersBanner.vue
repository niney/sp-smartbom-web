<script setup lang="ts">
import { ref } from 'vue'
import EmptyOrderRow from './EmptyOrderRow.vue'
import type {
  EmptyOrderRow as EmptyOrderRowType,
  PartnerOrderItem,
} from '../../views/ShipmentTracking.types'

defineProps<{
  rows: EmptyOrderRowType[]
  expandedSet: Set<number>
  itemsByPartnerOrderId: Map<number, PartnerOrderItem[]>
  loadingItIds: Set<string>
}>()

const emit = defineEmits<{
  toggle: [partnerOrderId: number]
  addShipment: [partnerOrderId: number]
  openProto: [partnerOrderId: number]
}>()

const opened = ref(false)
</script>

<template>
  <div
    v-if="rows.length > 0"
    class="rounded-lg border border-amber-200 dark:border-amber-700/40 bg-amber-50/50 dark:bg-amber-900/10 mb-4 overflow-hidden"
  >
    <button
      class="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-amber-100/50 dark:hover:bg-amber-900/20 cursor-pointer"
      @click="opened = !opened"
    >
      <svg
        class="h-4 w-4 text-amber-700 dark:text-amber-400 transition-transform shrink-0"
        :class="opened ? 'rotate-90' : ''"
        fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
      </svg>
      <span class="text-sm font-medium text-amber-900 dark:text-amber-200">
        🟡 선적 미입력 발주서 {{ rows.length }}건
      </span>
      <span class="ml-auto text-xs text-amber-700 dark:text-amber-300">
        {{ opened ? '접기' : '펼치기' }}
      </span>
    </button>

    <div
      v-if="opened"
      class="border-t border-amber-200 dark:border-amber-700/40 bg-white dark:bg-gray-900/40"
    >
      <EmptyOrderRow
        v-for="row in rows"
        :key="row.partnerOrder.id"
        :row="row"
        :expanded="expandedSet.has(row.partnerOrder.id)"
        :partner-order-items="itemsByPartnerOrderId.get(row.partnerOrder.id) || []"
        :items-loading="loadingItIds.has(row.estimate.itId) && !itemsByPartnerOrderId.has(row.partnerOrder.id)"
        @toggle="emit('toggle', row.partnerOrder.id)"
        @add-shipment="emit('addShipment', row.partnerOrder.id)"
        @open-proto="emit('openProto', row.partnerOrder.id)"
      />
    </div>
  </div>
</template>
