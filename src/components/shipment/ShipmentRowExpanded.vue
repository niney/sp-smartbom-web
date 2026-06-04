<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { statusStyle } from '../../utils/statusStyle'
import type {
  FlattenedShipmentRow,
  PartnerOrderItem,
} from '../../views/ShipmentTracking.types'

const props = defineProps<{
  row: FlattenedShipmentRow
  partnerOrderItems: PartnerOrderItem[]
  itemsLoading: boolean
}>()

const emit = defineEmits<{
  edit: []
  delete: []
  addShipment: []
  openProto: []
}>()

const router = useRouter()

const formatDate = (d: string | null) => (d ? moment(d).format('YYYY-MM-DD') : '-')
const formatPrice = (p: number | null) =>
  p == null || p === 0 ? '-' : p.toLocaleString() + '원'

const assignedIds = computed(() => new Set(props.row.shipment.assignedItemIds || []))
const otherShipmentByItem = computed(() => {
  const map = new Map<number, number>()
  for (const sh of props.row.partnerOrder.shipments || []) {
    if (sh.id === props.row.shipment.id) continue
    for (const id of sh.assignedItemIds || []) map.set(id, sh.id)
  }
  return map
})

const goToOrderDetail = () => {
  router.push({ name: 'PurchaseOrderDetail', params: { itId: props.row.estimate.itId } })
}
</script>

<template>
  <div class="bg-gray-50 dark:bg-gray-800/40 px-6 py-4 border-l-2 border-indigo-500/40">
    <!-- 발주서 미니 헤더 -->
    <div class="flex items-center flex-wrap gap-x-4 gap-y-1 mb-3 text-xs">
      <span class="font-semibold text-gray-900 dark:text-white">
        {{ row.estimate.itName }}
      </span>
      <span class="text-gray-500 dark:text-gray-400">·</span>
      <span class="text-gray-700 dark:text-gray-300">
        {{ row.partnerOrder.partnerName || '-' }}
      </span>
      <span
        v-if="row.partnerOrder.status"
        class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
        :class="statusStyle(row.partnerOrder.status)"
      >
        {{ row.partnerOrder.status }}
      </span>
      <span class="text-gray-500 dark:text-gray-400">
        결제: {{ row.partnerOrder.paymentTerms || '-' }}
      </span>
      <span
        v-if="row.partnerOrder.remittedAt"
        class="text-emerald-700 dark:text-emerald-400"
      >송금완료 {{ formatDate(row.partnerOrder.remittedAt) }}</span>
      <span v-else class="text-gray-400">미송금</span>
      <span class="text-gray-500 dark:text-gray-400">
        납기 {{ formatDate(row.partnerOrder.deliveryDate) }}
      </span>
      <span class="text-gray-500 dark:text-gray-400">
        총 {{ formatPrice(row.partnerOrder.orderPrice) }}
      </span>
      <button
        class="ml-auto text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer"
        @click="goToOrderDetail"
      >발주 상세 →</button>
    </div>

    <!-- 메모 -->
    <div
      v-if="row.shipment.notes"
      class="mb-3 px-3 py-2 rounded-lg bg-white dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap"
    >
      {{ row.shipment.notes }}
    </div>

    <!-- 항목 -->
    <div class="mb-3">
      <div class="text-xs text-gray-600 dark:text-gray-400 mb-1.5">
        배정 항목 ({{ row.shipment.assignedItemIds?.length || 0 }}건)
      </div>
      <div v-if="itemsLoading" class="py-3 text-center text-xs text-gray-400">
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
          <span
            v-if="item.orderItemId != null && assignedIds.has(item.orderItemId)"
            class="inline-block rounded-full px-2 py-0.5 text-[10px] bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
          >이 선적</span>
          <span
            v-else-if="item.orderItemId != null && otherShipmentByItem.has(item.orderItemId)"
            class="inline-block rounded-full px-2 py-0.5 text-[10px] bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
          >선적 #{{ otherShipmentByItem.get(item.orderItemId) }}</span>
          <span
            v-else-if="item.orderItemId != null"
            class="inline-block rounded-full px-2 py-0.5 text-[10px] bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500"
          >미배정</span>
        </li>
      </ul>
      <div v-else class="text-xs text-gray-400 py-2">
        발주항목이 없습니다.
      </div>
    </div>

    <!-- 액션 -->
    <div class="flex items-center gap-2">
      <button
        class="px-3 py-1 text-xs rounded-lg border border-gray-200 text-gray-700 hover:bg-white dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 cursor-pointer"
        @click="emit('edit')"
      >선적 수정</button>
      <button
        class="px-3 py-1 text-xs rounded-lg border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-700/40 dark:text-red-400 dark:hover:bg-red-900/20 cursor-pointer"
        @click="emit('delete')"
      >선적 삭제</button>
      <button
        class="px-3 py-1 text-xs rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-600/50 dark:text-amber-300 dark:hover:bg-amber-900/20 cursor-pointer"
        @click="emit('openProto')"
      >📦 선적 진행(목업)</button>
      <button
        class="ml-auto px-3 py-1 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
        @click="emit('addShipment')"
      >+ 이 발주서에 선적 추가</button>
    </div>
  </div>
</template>
