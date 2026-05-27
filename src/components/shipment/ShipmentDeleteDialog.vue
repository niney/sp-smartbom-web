<script setup lang="ts">
import { computed } from 'vue'
import moment from 'moment'
import type {
  SpShipmentDTO,
  PartnerOrderItem,
} from '../../views/ShipmentTracking.types'

const props = defineProps<{
  isOpen: boolean
  shipment: SpShipmentDTO | null
  partnerOrderItems: PartnerOrderItem[]
  itemsLoading: boolean
  submitting?: boolean
}>()

const emit = defineEmits<{
  close: []
  confirm: []
}>()

const formatDate = (d: string | null) => (d ? moment(d).format('YYYY-MM-DD') : '-')

const assignedItems = computed(() => {
  if (!props.shipment) return []
  const ids = new Set(props.shipment.assignedItemIds || [])
  return props.partnerOrderItems.filter(
    (i) => i.orderItemId != null && ids.has(i.orderItemId),
  )
})

const showProgressWarning = computed(
  () => !!props.shipment?.customsClearedAt || !!props.shipment?.deliveredAt,
)
</script>

<template>
  <div
    v-if="isOpen && shipment"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="!submitting && emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 520px; max-width: 92vw; max-height: 80vh;"
    >
      <div class="px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-base font-semibold m-0">선적 #{{ shipment.id }} 삭제</h3>
      </div>

      <div class="flex-1 overflow-auto px-5 py-4 space-y-3 text-sm">
        <div
          v-if="showProgressWarning"
          class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-700/40 dark:bg-amber-900/20 dark:text-amber-200"
        >
          ⚠ 이 선적은 통관/배송이 진행되었습니다. 삭제 전 한번 더 확인하세요.
        </div>

        <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <div class="text-gray-500 dark:text-gray-400">운송사</div>
          <div>{{ shipment.carrier || '-' }}</div>
          <div class="text-gray-500 dark:text-gray-400">송장</div>
          <div>{{ shipment.trackingNumber || '-' }}</div>
          <div class="text-gray-500 dark:text-gray-400">출고일</div>
          <div>{{ formatDate(shipment.shippedAt) }}</div>
          <div class="text-gray-500 dark:text-gray-400">통관/배송</div>
          <div>
            {{ formatDate(shipment.customsClearedAt) }} / {{ formatDate(shipment.deliveredAt) }}
          </div>
        </div>

        <div>
          <div class="text-xs text-gray-600 dark:text-gray-400 mb-1.5">
            배정 항목 {{ shipment.assignedItemIds?.length || 0 }}건이 미배정 상태로 돌아갑니다:
          </div>
          <div v-if="itemsLoading" class="text-xs text-gray-400 py-2">
            항목 불러오는 중...
          </div>
          <ul v-else-if="assignedItems.length > 0" class="rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700/60 max-h-40 overflow-auto">
            <li
              v-for="item in assignedItems"
              :key="item.estimateItemId"
              class="px-3 py-1.5 text-xs"
            >
              · {{ item.partName || item.pcbPartDocId }}
              <span class="text-gray-400 ml-1">×{{ item.qty }}</span>
            </li>
          </ul>
          <div v-else class="text-xs text-gray-400 py-1">
            배정된 항목 없음
          </div>
        </div>

        <p class="text-[11px] text-gray-500 dark:text-gray-400">
          메모/타임라인 정보는 복구할 수 없습니다.
        </p>
      </div>

      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <button
          type="button"
          class="px-4 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 cursor-pointer"
          :disabled="submitting"
          @click="emit('close')"
        >
          취소
        </button>
        <button
          type="button"
          class="px-4 py-1.5 text-sm rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          :disabled="submitting"
          @click="emit('confirm')"
        >
          {{ submitting ? '삭제 중...' : '삭제' }}
        </button>
      </div>
    </div>
  </div>
</template>
