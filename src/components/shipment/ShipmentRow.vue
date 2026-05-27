<script setup lang="ts">
import moment from 'moment'
import ShipmentStatusBadge from './ShipmentStatusBadge.vue'
import ShipmentTimeline from './ShipmentTimeline.vue'
import type { FlattenedShipmentRow } from '../../views/ShipmentTracking.types'

defineProps<{
  row: FlattenedShipmentRow
  expanded: boolean
}>()

const emit = defineEmits<{
  toggle: []
}>()

const formatDate = (d: string | null) => (d ? moment(d).format('YYYY-MM-DD') : '-')
</script>

<template>
  <div
    class="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/40 cursor-pointer transition-colors"
    @click="emit('toggle')"
  >
    <!-- 펼침 caret -->
    <svg
      class="h-4 w-4 text-gray-400 transition-transform shrink-0"
      :class="expanded ? 'rotate-90' : ''"
      fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
    >
      <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
    </svg>

    <!-- 견적/협력사 -->
    <div class="min-w-0 flex-shrink basis-56">
      <div class="text-sm font-medium text-gray-900 dark:text-white truncate">
        {{ row.estimate.itName }}
      </div>
      <div class="text-xs text-gray-500 dark:text-gray-400 truncate">
        {{ row.partnerOrder.partnerName || '-' }}
      </div>
    </div>

    <!-- status -->
    <div class="basis-20 shrink-0">
      <ShipmentStatusBadge :status="row.shipment.status" />
    </div>

    <!-- 운송사·송장 -->
    <div class="min-w-0 flex-shrink basis-44">
      <div class="text-xs text-gray-700 dark:text-gray-300 truncate">
        {{ row.shipment.carrier || '-' }}
      </div>
      <div class="text-[11px] text-gray-500 dark:text-gray-400 truncate">
        <a
          v-if="row.shipment.trackingUrl && row.shipment.trackingNumber"
          :href="row.shipment.trackingUrl"
          target="_blank"
          rel="noopener"
          class="hover:text-indigo-600 dark:hover:text-indigo-400"
          @click.stop
        >
          {{ row.shipment.trackingNumber }}
        </a>
        <span v-else>{{ row.shipment.trackingNumber || '-' }}</span>
      </div>
    </div>

    <!-- 타임라인 -->
    <div class="basis-72 shrink-0">
      <ShipmentTimeline
        :shipped-at="row.shipment.shippedAt"
        :customs-cleared-at="row.shipment.customsClearedAt"
        :arrived-at="row.shipment.arrivedAt"
        :delivered-at="row.shipment.deliveredAt"
      />
    </div>

    <!-- 항목 N건 -->
    <div class="basis-16 text-xs text-gray-500 dark:text-gray-400 shrink-0 text-center">
      항목 {{ row.shipment.assignedItemIds?.length || 0 }}
    </div>

    <!-- 출고일 -->
    <div class="basis-24 text-xs text-gray-500 dark:text-gray-400 shrink-0 text-right">
      {{ formatDate(row.shipment.shippedAt) }}
    </div>
  </div>
</template>
