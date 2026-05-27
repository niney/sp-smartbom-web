<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import moment from 'moment'
import {
  STATUS_SUGGESTIONS,
  CARRIER_SUGGESTIONS,
} from '../../views/ShipmentTracking.types'
import type {
  SpShipmentDTO,
  SpShipmentUpsertDTO,
  PartnerOrderItem,
} from '../../views/ShipmentTracking.types'

const props = defineProps<{
  isOpen: boolean
  mode: 'create' | 'edit'
  partnerOrderDocId: number
  partnerOrderName: string
  partnerOrderItems: PartnerOrderItem[]
  // 같은 발주서 내 다른 선적들 (배정 충돌 표시용)
  siblingShipments: SpShipmentDTO[]
  // edit 모드일 때 편집 대상
  shipment: SpShipmentDTO | null
  itemsLoading: boolean
  submitting?: boolean
}>()

const emit = defineEmits<{
  close: []
  submit: [payload: SpShipmentUpsertDTO]
}>()

const status = ref<string>('')
const carrier = ref<string>('')
const trackingNumber = ref<string>('')
const trackingUrl = ref<string>('')
const shippedAt = ref<string>('') // YYYY-MM-DD
const customsClearedAt = ref<string>('')
const arrivedAt = ref<string>('')
const deliveredAt = ref<string>('')
const notes = ref<string>('')
const selectedItemIds = ref<Set<number>>(new Set())

const initialSnapshot = ref('')

const isoToDate = (iso: string | null) => (iso ? moment(iso).format('YYYY-MM-DD') : '')
const dateToIso = (d: string) => (d ? new Date(`${d}T00:00:00`).toISOString() : null)

const computeSnapshot = () =>
  JSON.stringify({
    status: status.value,
    carrier: carrier.value,
    trackingNumber: trackingNumber.value,
    trackingUrl: trackingUrl.value,
    shippedAt: shippedAt.value,
    customsClearedAt: customsClearedAt.value,
    arrivedAt: arrivedAt.value,
    deliveredAt: deliveredAt.value,
    notes: notes.value,
    items: [...selectedItemIds.value].sort(),
  })

const isDirty = computed(() => computeSnapshot() !== initialSnapshot.value)

const reset = () => {
  if (props.mode === 'edit' && props.shipment) {
    const s = props.shipment
    status.value = s.status || ''
    carrier.value = s.carrier || ''
    trackingNumber.value = s.trackingNumber || ''
    trackingUrl.value = s.trackingUrl || ''
    shippedAt.value = isoToDate(s.shippedAt)
    customsClearedAt.value = isoToDate(s.customsClearedAt)
    arrivedAt.value = isoToDate(s.arrivedAt)
    deliveredAt.value = isoToDate(s.deliveredAt)
    notes.value = s.notes || ''
    selectedItemIds.value = new Set(s.assignedItemIds || [])
  } else {
    status.value = '출고준비'
    carrier.value = ''
    trackingNumber.value = ''
    trackingUrl.value = ''
    shippedAt.value = ''
    customsClearedAt.value = ''
    arrivedAt.value = ''
    deliveredAt.value = ''
    notes.value = ''
    selectedItemIds.value = new Set()
  }
  initialSnapshot.value = computeSnapshot()
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) reset()
  },
)

// 같은 발주서 내 다른 선적에 배정된 항목 → shipmentId 매핑
const otherAssignedMap = computed<Map<number, number>>(() => {
  const map = new Map<number, number>()
  for (const sh of props.siblingShipments) {
    if (props.mode === 'edit' && props.shipment && sh.id === props.shipment.id) continue
    for (const itemId of sh.assignedItemIds || []) map.set(itemId, sh.id)
  }
  return map
})

const itemsToSteal = computed(() => {
  const items: { item: PartnerOrderItem; fromShipmentId: number }[] = []
  for (const item of props.partnerOrderItems) {
    if (item.orderItemId == null) continue
    if (!selectedItemIds.value.has(item.orderItemId)) continue
    const fromId = otherAssignedMap.value.get(item.orderItemId)
    if (fromId !== undefined) items.push({ item, fromShipmentId: fromId })
  }
  return items
})

const trackingUrlInvalid = computed(
  () => trackingUrl.value !== '' && !/^https?:\/\//.test(trackingUrl.value),
)

const dateOrderWarning = computed(() => {
  const dates: { label: string; value: string }[] = [
    { label: '출고', value: shippedAt.value },
    { label: '통관', value: customsClearedAt.value },
    { label: '입항', value: arrivedAt.value },
    { label: '배송', value: deliveredAt.value },
  ].filter((d) => d.value)
  for (let i = 1; i < dates.length; i++) {
    if (dates[i].value < dates[i - 1].value) {
      return `${dates[i].label}일이 ${dates[i - 1].label}일보다 빠릅니다`
    }
  }
  return ''
})

const submitDisabled = computed(() => {
  if (props.submitting) return true
  if (props.mode === 'create' && selectedItemIds.value.size === 0) return true
  return false
})

const toggleItem = (itemId: number) => {
  const next = new Set(selectedItemIds.value)
  if (next.has(itemId)) next.delete(itemId)
  else next.add(itemId)
  selectedItemIds.value = next
}

const selectAll = () => {
  const next = new Set<number>()
  for (const item of props.partnerOrderItems) {
    if (item.orderItemId != null) next.add(item.orderItemId)
  }
  selectedItemIds.value = next
}

const selectUnassigned = () => {
  const next = new Set<number>()
  for (const item of props.partnerOrderItems) {
    if (item.orderItemId == null) continue
    if (!otherAssignedMap.value.has(item.orderItemId)) next.add(item.orderItemId)
  }
  selectedItemIds.value = next
}

const clearSelection = () => {
  selectedItemIds.value = new Set()
}

const setNow = (which: 'shipped' | 'customs' | 'arrived' | 'delivered') => {
  const today = moment().format('YYYY-MM-DD')
  if (which === 'shipped') shippedAt.value = today
  else if (which === 'customs') customsClearedAt.value = today
  else if (which === 'arrived') arrivedAt.value = today
  else if (which === 'delivered') deliveredAt.value = today
}

const handleClose = () => {
  if (isDirty.value && !confirm('저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?')) return
  emit('close')
}

const handleSubmit = () => {
  if (submitDisabled.value) return
  if (itemsToSteal.value.length > 0) {
    const lines = itemsToSteal.value
      .map((s) => ` · ${s.item.partName || s.item.pcbPartDocId} → 선적 #${s.fromShipmentId}에서 가져옴`)
      .join('\n')
    if (!confirm(`다음 항목이 다른 선적에서 이 선적으로 이동합니다:\n${lines}\n\n계속하시겠습니까?`)) return
  }
  const payload: SpShipmentUpsertDTO = {
    status: status.value || null,
    carrier: carrier.value || null,
    trackingNumber: trackingNumber.value || null,
    trackingUrl: trackingUrl.value || null,
    shippedAt: dateToIso(shippedAt.value),
    customsClearedAt: dateToIso(customsClearedAt.value),
    arrivedAt: dateToIso(arrivedAt.value),
    deliveredAt: dateToIso(deliveredAt.value),
    notes: notes.value || null,
    assignedItemIds: [...selectedItemIds.value],
  }
  emit('submit', payload)
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="!submitting && handleClose()"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 800px; max-width: 92vw; max-height: 90vh;"
    >
      <!-- 헤더 -->
      <div
        class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700"
      >
        <div>
          <h3 class="text-base font-semibold m-0">
            {{ mode === 'create' ? '선적 추가' : '선적 수정' }}
          </h3>
          <p class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            {{ partnerOrderName }}
          </p>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-gray-700"
          :disabled="submitting"
          @click="handleClose"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 본문 -->
      <div class="flex-1 overflow-auto px-5 py-4 space-y-5">
        <!-- 기본 정보 -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">상태</label>
            <input
              v-model="status"
              type="text"
              list="shipment-status-list"
              class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              placeholder="자유 입력"
            />
            <datalist id="shipment-status-list">
              <option v-for="s in STATUS_SUGGESTIONS" :key="s" :value="s" />
            </datalist>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">운송사</label>
            <input
              v-model="carrier"
              type="text"
              list="shipment-carrier-list"
              class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              placeholder="자유 입력"
            />
            <datalist id="shipment-carrier-list">
              <option v-for="c in CARRIER_SUGGESTIONS" :key="c" :value="c" />
            </datalist>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">송장번호</label>
            <input
              v-model="trackingNumber"
              type="text"
              class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">추적 URL</label>
            <input
              v-model="trackingUrl"
              type="text"
              class="w-full rounded-lg border px-3 py-1.5 text-sm focus:outline-none dark:bg-gray-800 dark:text-white"
              :class="trackingUrlInvalid
                ? 'border-red-400 focus:border-red-500'
                : 'border-gray-200 focus:border-indigo-500 dark:border-gray-600'"
              placeholder="https://..."
            />
            <p v-if="trackingUrlInvalid" class="mt-0.5 text-[11px] text-red-600 dark:text-red-400">
              http(s):// 로 시작해야 합니다 (저장은 가능)
            </p>
          </div>
        </div>

        <!-- 일자 4종 -->
        <div>
          <div class="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">진행 일자 (모두 선택)</div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] text-gray-500 dark:text-gray-400 mb-1">출고일</label>
              <div class="flex gap-1">
                <input
                  v-model="shippedAt"
                  type="date"
                  class="flex-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="button"
                  class="px-2 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                  @click="setNow('shipped')"
                >지금</button>
              </div>
            </div>
            <div>
              <label class="block text-[11px] text-gray-500 dark:text-gray-400 mb-1">
                통관 완료일 <span class="text-gray-400">(국내건은 비워두세요)</span>
              </label>
              <div class="flex gap-1">
                <input
                  v-model="customsClearedAt"
                  type="date"
                  class="flex-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="button"
                  class="px-2 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                  @click="setNow('customs')"
                >지금</button>
              </div>
            </div>
            <div>
              <label class="block text-[11px] text-gray-500 dark:text-gray-400 mb-1">입항/도착일</label>
              <div class="flex gap-1">
                <input
                  v-model="arrivedAt"
                  type="date"
                  class="flex-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="button"
                  class="px-2 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                  @click="setNow('arrived')"
                >지금</button>
              </div>
            </div>
            <div>
              <label class="block text-[11px] text-gray-500 dark:text-gray-400 mb-1">배송 완료일</label>
              <div class="flex gap-1">
                <input
                  v-model="deliveredAt"
                  type="date"
                  class="flex-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="button"
                  class="px-2 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                  @click="setNow('delivered')"
                >지금</button>
              </div>
            </div>
          </div>
          <p v-if="dateOrderWarning" class="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
            ⚠ {{ dateOrderWarning }} (저장은 가능)
          </p>
        </div>

        <!-- 메모 -->
        <div>
          <label class="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">메모</label>
          <textarea
            v-model="notes"
            rows="2"
            class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
        </div>

        <!-- 항목 배정 -->
        <div>
          <div class="flex items-center justify-between mb-2">
            <div class="text-xs font-medium text-gray-600 dark:text-gray-400">
              배정 항목 ({{ selectedItemIds.size }} / {{ partnerOrderItems.filter(i => i.orderItemId != null).length }})
            </div>
            <div class="flex gap-1">
              <button
                type="button"
                class="px-2 py-1 text-[11px] rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                @click="selectUnassigned"
              >미배정 전체</button>
              <button
                type="button"
                class="px-2 py-1 text-[11px] rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                @click="selectAll"
              >전체 선택</button>
              <button
                type="button"
                class="px-2 py-1 text-[11px] rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
                @click="clearSelection"
              >전체 해제</button>
            </div>
          </div>

          <div v-if="itemsLoading" class="py-8 text-center text-sm text-gray-400">
            항목 불러오는 중...
          </div>
          <div
            v-else-if="partnerOrderItems.length === 0"
            class="py-8 text-center text-sm text-gray-400"
          >
            발주항목이 없습니다.
          </div>
          <ul v-else class="border border-gray-200 dark:border-gray-700 rounded-lg divide-y divide-gray-100 dark:divide-gray-700/60 max-h-80 overflow-auto">
            <li
              v-for="item in partnerOrderItems"
              :key="item.estimateItemId"
              class="flex items-center gap-3 px-3 py-2 text-sm"
              :class="{
                'bg-blue-50/40 dark:bg-blue-900/10': item.orderItemId != null && selectedItemIds.has(item.orderItemId) && !otherAssignedMap.get(item.orderItemId!),
                'bg-gray-50 dark:bg-gray-800/40': item.orderItemId != null && otherAssignedMap.has(item.orderItemId),
                'opacity-60': item.orderItemId == null,
              }"
            >
              <input
                type="checkbox"
                class="cursor-pointer"
                :disabled="item.orderItemId == null"
                :checked="item.orderItemId != null && selectedItemIds.has(item.orderItemId)"
                @change="item.orderItemId != null && toggleItem(item.orderItemId)"
              />
              <div class="flex-1 min-w-0">
                <div class="truncate text-gray-900 dark:text-white">
                  {{ item.partName || item.pcbPartDocId }}
                  <span class="text-xs text-gray-400 ml-1">×{{ item.qty }}</span>
                </div>
                <div class="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {{ item.manufacturerName || '-' }}
                </div>
              </div>
              <span
                v-if="item.orderStatus"
                class="inline-block rounded-full px-2 py-0.5 text-[10px] bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
              >
                {{ item.orderStatus }}
              </span>
              <span
                v-if="item.orderItemId == null"
                class="text-[10px] text-gray-400"
              >발주 미생성</span>
              <span
                v-else-if="otherAssignedMap.has(item.orderItemId)"
                class="text-[10px] rounded-full px-2 py-0.5 bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
              >→ 선적 #{{ otherAssignedMap.get(item.orderItemId) }}에서 가져옴</span>
            </li>
          </ul>

          <p v-if="mode === 'create' && selectedItemIds.size === 0" class="mt-1 text-[11px] text-red-600 dark:text-red-400">
            선적에 항목이 1개 이상 필요합니다
          </p>
          <p v-else-if="mode === 'edit' && selectedItemIds.size === 0" class="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
            ⚠ 항목이 0개입니다 (저장은 가능)
          </p>
        </div>
      </div>

      <!-- 푸터 -->
      <div
        class="flex items-center justify-end gap-2 px-5 py-3 border-t shrink-0 border-gray-200 dark:border-gray-700"
      >
        <button
          type="button"
          class="px-4 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 cursor-pointer"
          :disabled="submitting"
          @click="handleClose"
        >
          취소
        </button>
        <button
          type="button"
          class="px-4 py-1.5 text-sm rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          :disabled="submitDisabled"
          @click="handleSubmit"
        >
          {{ submitting ? '저장 중...' : '저장' }}
        </button>
      </div>
    </div>
  </div>
</template>
