<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import type { PartnerOrder, DetailResponse } from './RfqHistory.types'
import RfqItemTable from '../components/rfq/RfqItemTable.vue'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const itId = route.params.itId as string
const partnerMbNo = route.params.partnerMbNo as string

const order = ref<PartnerOrder | null>(null)
const loading = ref(false)

const fetchDetail = async () => {
  loading.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/${itId}/${partnerMbNo}`)
    const json: DetailResponse = await res.json()
    if (json.result) {
      order.value = json.data
    }
  } catch (e) {
    console.error('Failed to fetch partner order detail:', e)
  } finally {
    loading.value = false
  }
}

const formatDateTime = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD HH:mm')
}

const formatPrice = (price: number | null | undefined) => {
  if (price == null || price === 0) return '-'
  return price.toLocaleString() + '원'
}

const statusStyle = (status: string) => {
  if (!status) return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
  if (status.includes('완료') || status.includes('확정'))
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
  if (status.includes('진행') || status.includes('요청'))
    return 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
  if (status.includes('취소') || status.includes('반려'))
    return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'
  return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
}

const handleEstimatePriceUpdate = (uuid: string, value: string) => {
  if (!order.value?.metaItem) return
  if (!order.value.metaItem[uuid]) {
    order.value.metaItem[uuid] = {}
  }
  order.value.metaItem[uuid].estimatePrice = value
}

onMounted(() => {
  fetchDetail()
})
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">RFQ 상세</h1>
      <template v-if="order">
        <span class="text-gray-300 dark:text-gray-600">|</span>
        <span class="text-sm text-gray-500 dark:text-gray-400">{{ order.itemName || order.itId }}</span>
      </template>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>
    <div v-else-if="!order" class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <template v-else>
      <!-- 요약 그리드 4열 -->
      <div
        style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px 24px"
        class="rounded-lg border border-gray-200 px-5 py-4 dark:border-gray-700 mb-6"
      >
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">상태</p>
          <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium leading-tight" :class="statusStyle(order.status)">{{ order.status || '-' }}</span>
        </div>
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">구분</p>
          <span v-if="order.metaItem" class="inline-block rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium leading-tight text-violet-700 dark:bg-violet-900/30 dark:text-violet-400">개별</span>
          <span v-else class="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium leading-tight text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">파일</span>
        </div>
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">가격</p>
          <p class="text-sm font-semibold text-gray-900 dark:text-white leading-tight">{{ formatPrice(order.price) }}</p>
        </div>
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">요청일</p>
          <p class="text-sm text-gray-900 dark:text-white leading-tight">{{ formatDateTime(order.writeDate) }}</p>
        </div>
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">협력사</p>
          <p class="text-sm font-medium text-gray-900 dark:text-white leading-tight">{{ order.partnerName || order.partnerNick || '-' }}</p>
        </div>
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">이메일</p>
          <p class="text-sm text-gray-900 dark:text-white leading-tight truncate">{{ order.partnerEmail || '-' }}</p>
        </div>
        <div>
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">연락처</p>
          <p class="text-sm text-gray-900 dark:text-white leading-tight">{{ order.partnerHp || '-' }}</p>
        </div>
        <div v-if="order.forwarder">
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">포워더</p>
          <p class="text-sm text-gray-900 dark:text-white leading-tight">{{ order.forwarder }}</p>
        </div>
        <div v-if="order.tracking">
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">추적번호</p>
          <p class="text-sm text-gray-900 dark:text-white leading-tight">{{ order.tracking }}</p>
        </div>
        <div v-if="order.memo" style="grid-column:1/-1">
          <p class="text-[11px] leading-none text-gray-400 dark:text-gray-500 mb-1.5">메모</p>
          <p class="text-sm text-gray-900 dark:text-white leading-tight">{{ order.memo }}</p>
        </div>
      </div>

      <!-- 아이템 목록 -->
      <RfqItemTable
        v-if="order.itemExplan?.length"
        :items="order.itemExplan"
        :meta-item="order.metaItem"
        @update-estimate-price="handleEstimatePriceUpdate"
      />
    </template>
  </div>
</template>
