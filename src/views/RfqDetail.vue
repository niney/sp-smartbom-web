<script setup lang="ts">
import { ref, computed, onMounted, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authFetch } from '../services/fetchService'
import type { EstimateDetail, EstimateDetailResponse } from './RfqHistory.types'
import RfqItemTable from '../components/rfq/RfqItemTable.vue'
import { getNeededQty } from '../components/rfq/rfqQty'
import ToastMessage from '../components/ui/ToastMessage.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import type { SelectOption } from '../components/ui/SelectBox.vue'
import { useToast } from '../composables/useToast'
import { useCurrentUser } from '../composables/useCurrentUser'

// 관리자가 마스터딜러 협력사 PED 진입 시 — 하위 진행 상태까지 보이는 RfqDetailMaster를 readonly로 표시
const RfqDetailMaster = defineAsyncComponent(() => import('./RfqDetailMaster.vue'))
const { role } = useCurrentUser()

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const id = route.params.id as string

const { showToast } = useToast()
const detail = ref<EstimateDetail | null>(null)
const loading = ref(false)
const saving = ref(false)

const statusOptions: SelectOption[] = [
  { value: '협력사 견적접수', label: '협력사 견적접수' },
  { value: '협력사 견적완료', label: '협력사 견적완료' },
]

// 세트수량 정보가 내려온 견적서만 set-aware 동작 (기존 견적서는 변화 없음)
const hasSetInfo = computed(
  () => detail.value != null && (detail.value.setQuantity != null || detail.value.spareQuantity != null),
)

// 입력 전 기본 수량 — 세트 반영 필요수량 미만이면 필요수량으로 보정
const getDefaultQty = (item: EstimateDetail['items'][number]): number => {
  const base = item.selectedPrice?.qty ?? item.qty ?? 0
  if (!hasSetInfo.value || !detail.value) return base
  return Math.max(base, getNeededQty(item, detail.value.setQuantity, detail.value.spareQuantity))
}

const getDefaultSelectedPrice = (item: EstimateDetail['items'][number]) => ({
  pkg: item.selectedPrice?.pkg ?? null,
  breakQuantity: 0,
  unitPrice: 0,
  qty: getDefaultQty(item),
  moq: 0,
  stock: item.qty || 0,
})

const getEffectiveSelectedPrice = (item: EstimateDetail['items'][number]) => {
  const base = getDefaultSelectedPrice(item)
  const selectedPrice = item.partnerSelectedPrice
  if (!selectedPrice) return base

  return {
    ...base,
    ...selectedPrice,
    breakQuantity: selectedPrice.breakQuantity ?? base.breakQuantity,
    unitPrice: selectedPrice.unitPrice ?? base.unitPrice,
    qty: selectedPrice.qty ?? base.qty,
    moq: selectedPrice.moq ?? base.moq,
    stock: selectedPrice.stock ?? base.stock,
    pkg: selectedPrice.pkg ?? base.pkg,
  }
}

const handleStatusChange = async (newStatus: string) => {
  if (!detail.value) return
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/partnerEstimateDocuments/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mbNo: detail.value.mbNo,
        status: newStatus,
      }),
    })
    const json: EstimateDetailResponse = await res.json()
    if (json.result) {
      detail.value.status = newStatus
      showToast('상태가 변경되었습니다.', 'success')
    } else {
      showToast('상태 변경에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to update status:', e)
    showToast('상태 변경에 실패하였습니다.', 'error')
  }
}

const fetchDetail = async () => {
  loading.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/partnerEstimateDocuments/${id}`)
    const json: EstimateDetailResponse = await res.json()
    if (json.result) {
      detail.value = json.data
    }
  } catch (e) {
    console.error('Failed to fetch estimate detail:', e)
  } finally {
    loading.value = false
  }
}

const handleUnitPriceUpdate = (index: number, value: number) => {
  if (!detail.value) return
  const item = detail.value.items[index]
  if (!item) return
  const selectedPrice = getEffectiveSelectedPrice(item)
  selectedPrice.unitPrice = value
  item.partnerSelectedPrice = selectedPrice
}

const handleQtyUpdate = (index: number, value: number) => {
  if (!detail.value) return
  const item = detail.value.items[index]
  if (!item) return
  const selectedPrice = getEffectiveSelectedPrice(item)
  selectedPrice.qty = value
  item.partnerSelectedPrice = selectedPrice
}

const handleDateCodeUpdate = (index: number, value: string) => {
  if (!detail.value) return
  const item = detail.value.items[index]
  if (item) item.partnerDateCode = value
}

const handleDeliveryDateUpdate = (index: number, value: string) => {
  if (!detail.value) return
  const item = detail.value.items[index]
  if (item) item.partnerDeliveryDate = value
}

const handleStockUpdate = (index: number, value: number) => {
  if (!detail.value) return
  const item = detail.value.items[index]
  if (!item) return
  const selectedPrice = getEffectiveSelectedPrice(item)
  selectedPrice.stock = value
  item.partnerSelectedPrice = selectedPrice
}

const totalEstimatePrice = computed(() => {
  if (!detail.value) return 0
  return detail.value.items.reduce((sum, item) => {
    const price = item.partnerSelectedPrice ?? { unitPrice: 0, qty: 0 }
    return sum + (price.unitPrice || 0) * (price.qty ?? item.qty ?? 0)
  }, 0)
})

const handleSave = async () => {
  if (!detail.value) return
  saving.value = true
  try {
    const items = detail.value.items.map(item => ({
      estimateItemId: item.estimateItemId,
      selectedPrice: JSON.stringify(getEffectiveSelectedPrice(item)),
      status: item.partnerStatus ?? undefined,
      memo: item.partnerMemo ?? undefined,
      dateCode: item.partnerDateCode ?? undefined,
      deliveryDate: item.partnerDeliveryDate ?? undefined,
    }))

    const latestDeliveryDate = detail.value.items
      .map(item => item.partnerDeliveryDate)
      .filter((d): d is string => !!d)
      .sort()
      .pop() ?? undefined

    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/partnerEstimateDocuments/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mbNo: detail.value.mbNo,
        estimatePrice: totalEstimatePrice.value,
        deliveryDate: latestDeliveryDate,
        items,
      }),
    })
    const json: EstimateDetailResponse = await res.json()
    if (json.result) {
      detail.value = json.data
      showToast('저장되었습니다.', 'success')
    } else {
      showToast('저장에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to save estimate detail:', e)
    showToast('저장에 실패하였습니다.', 'error')
  } finally {
    saving.value = false
  }
}

// ADMIN이 마스터딜러 PED를 클릭한 경우 → RfqDetailMaster readonly 위임
const showMasterReadonly = computed(
  () => role.value === 'ADMIN' && detail.value?.masterDealer === true,
)

onMounted(() => {
  fetchDetail()
})
</script>

<template>
  <RfqDetailMaster v-if="showMasterReadonly" :ped-id="id" :readonly="true" />
  <div v-else class="p-6">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <button
          @click="router.back()"
          class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
          </svg>
        </button>
        <h1 class="text-base font-bold text-gray-900 dark:text-white">RFQ 상세</h1>
        <template v-if="detail">
          <span class="text-gray-300 dark:text-gray-600">|</span>
          <span class="text-sm text-gray-500 dark:text-gray-400">{{ detail.itName || detail.itId }}</span>
          <span
            v-if="hasSetInfo"
            class="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400"
            title="필요수량 = BOM수량 × (세트 + 예비)"
          >세트 {{ detail.setQuantity ?? 1 }} · 예비 {{ detail.spareQuantity ?? 0 }}</span>
        </template>
      </div>
      <div v-if="detail" class="flex items-center gap-2">
        <SelectBox
          :options="statusOptions"
          :model-value="detail.status"
          placeholder="상태 선택"
          show-empty-option
          empty-option-label="상태 없음"
          auto-width
          @update:model-value="handleStatusChange"
        />
        <button
          @click="handleSave"
          :disabled="saving"
          class="cursor-pointer rounded-lg border px-4 py-1.5 text-xs font-medium transition-colors
            border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100
            dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20
            disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {{ saving ? '저장 중...' : '저장' }}
        </button>
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>
    <div v-else-if="!detail" class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <template v-else>
      <!-- 아이템 목록 -->
      <RfqItemTable
        v-if="detail.items?.length"
        :items="detail.items"
        :set-quantity="detail.setQuantity"
        :spare-quantity="detail.spareQuantity"
        @update-unit-price="handleUnitPriceUpdate"
        @update-qty="handleQtyUpdate"
        @update-stock="handleStockUpdate"
        @update-date-code="handleDateCodeUpdate"
        @update-delivery-date="handleDeliveryDateUpdate"
      />
      <div v-else class="py-12 text-center text-gray-400">항목이 없습니다.</div>
    </template>
    <ToastMessage />
  </div>
</template>
