<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import type { PartnerOrder, SearchResponse } from './RfqHistory.types'

const router = useRouter()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const orders = ref<PartnerOrder[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)

// 검색 필터
const searchItId = ref('')
const searchStatus = ref('')

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchOrders = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    if (searchItId.value) params.set('itId', searchItId.value)
    if (searchStatus.value) params.set('status', searchStatus.value)

    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/_search?${params}`)
    const json: SearchResponse = await res.json()
    orders.value = json.data || []
    totalCount.value = json.totalCount || 0
  } catch (e) {
    console.error('Failed to fetch partner orders:', e)
  } finally {
    loading.value = false
  }
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchOrders()
}

const handleSearch = () => {
  currentPage.value = 1
  fetchOrders()
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatDateTime = (dateStr: string) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD HH:mm')
}

const formatPrice = (price: number | null | undefined) => {
  if (price == null || price === 0) return '-'
  return price.toLocaleString() + '원'
}

const statusStyle = (status: string) => {
  if (!status) return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
  const s = status.toLowerCase()
  if (s.includes('완료') || s.includes('확정'))
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
  if (s.includes('진행') || s.includes('요청'))
    return 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
  if (s.includes('취소') || s.includes('반려'))
    return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'
  return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
}

const goToDetail = (order: PartnerOrder) => {
  router.push({ name: 'RfqDetail', params: { itId: order.itId, partnerMbNo: String(order.partnerMbNo) } })
}

onMounted(() => {
  fetchOrders()
})
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">RFQ 내역</h1>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
    </div>

    <!-- 검색 필터 -->
    <div class="flex items-center gap-3 mb-4">
      <input
        v-model="searchItId"
        type="text"
        placeholder="아이템 ID"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500"
        @keydown.enter="handleSearch"
      />
      <select
        v-model="searchStatus"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
      >
        <option value="">전체 상태</option>
        <option value="협력사 견적요청">협력사 견적요청</option>
        <option value="견적완료">견적완료</option>
        <option value="발주 확정">발주 확정</option>
        <option value="배송 중">배송 중</option>
        <option value="완료">완료</option>
        <option value="취소">취소</option>
      </select>
      <button
        @click="handleSearch"
        class="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
      >
        검색
      </button>
    </div>

    <!-- 테이블 -->
    <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium min-w-14">No</th>
            <th class="px-4 py-3 font-medium min-w-18 text-center">구분</th>
            <th class="px-4 py-3 font-medium min-w-60">아이템명</th>
            <th class="px-4 py-3 font-medium min-w-36">협력사</th>
            <th class="px-4 py-3 font-medium min-w-32">상태</th>
            <th class="px-4 py-3 font-medium min-w-16 text-center">선정</th>
            <th class="px-4 py-3 font-medium min-w-24 text-right">가격</th>
            <th class="px-4 py-3 font-medium min-w-28">배송일</th>
            <th class="px-4 py-3 font-medium min-w-28">추적번호</th>
            <th class="px-4 py-3 font-medium min-w-28">견적 파일</th>
            <th class="px-4 py-3 font-medium min-w-28">요청일</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading">
            <td colspan="11" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td colspan="11" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="(order, idx) in orders"
            :key="order.id ?? idx"
            class="hover:bg-gray-50 cursor-pointer transition-colors dark:hover:bg-gray-800"
            @click="goToDetail(order)"
          >
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              {{ (currentPage - 1) * pageSize + idx + 1 }}
            </td>
            <td class="px-4 py-3 text-center">
              <span
                v-if="order.metaItem"
                class="inline-block rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-900/30 dark:text-violet-400"
              >개별</span>
              <span
                v-else
                class="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
              >파일</span>
            </td>
            <td class="px-4 py-3 text-gray-900 dark:text-white">
              <div class="font-medium">{{ order.itemName || order.itId }}</div>
              <div v-if="order.itemMaker || order.itemModel" class="text-xs text-gray-500 dark:text-gray-400">
                {{ [order.itemMaker, order.itemModel].filter(Boolean).join(' / ') }}
              </div>
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              <div>{{ order.partnerName || order.partnerNick || `#${order.partnerMbNo}` }}</div>
              <div v-if="order.partnerEmail" class="text-xs text-gray-500 dark:text-gray-400">{{ order.partnerEmail }}</div>
            </td>
            <td class="px-4 py-3">
              <span
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                :class="statusStyle(order.status)"
              >
                {{ order.status || '-' }}
              </span>
            </td>
            <td class="px-4 py-3 text-center">
              <span
                v-if="order.isSelectPartner === 1"
                class="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
              >선정</span>
              <span v-else class="text-gray-400">-</span>
            </td>
            <td class="px-4 py-3 text-right text-gray-900 dark:text-white">
              {{ formatPrice(order.price) }}
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              {{ formatDate(order.shipping) }}
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              {{ order.tracking || '-' }}
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              <span v-if="order.estimateFile1" class="text-indigo-600 dark:text-indigo-400">
                {{ order.estimateFile1Subj || '파일' }}
              </span>
              <span v-else>-</span>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              {{ formatDate(order.writeDate) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 페이지네이션 -->
    <div v-if="totalPages > 1" class="flex items-center justify-center gap-1 mt-6">
      <button
        @click="goToPage(currentPage - 1)"
        :disabled="currentPage === 1"
        class="px-3 py-1.5 rounded text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        이전
      </button>
      <template v-for="page in totalPages" :key="page">
        <button
          v-if="page === 1 || page === totalPages || (page >= currentPage - 2 && page <= currentPage + 2)"
          @click="goToPage(page)"
          class="px-3 py-1.5 rounded text-sm border"
          :class="page === currentPage
            ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white'
            : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700'"
        >
          {{ page }}
        </button>
        <span
          v-else-if="page === currentPage - 3 || page === currentPage + 3"
          class="px-1 text-gray-400"
        >...</span>
      </template>
      <button
        @click="goToPage(currentPage + 1)"
        :disabled="currentPage === totalPages"
        class="px-3 py-1.5 rounded text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        다음
      </button>
    </div>
  </div>
</template>
