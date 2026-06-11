<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { useCurrentUser } from '../composables/useCurrentUser'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { role } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')

interface PcbPartnerOrder {
  id: number
  itId: string
  partnerMbNo: number
  partnerCompanyName: string | null
  status: string
  price: number | null
  writeDate: string
  modifyDate: string | null
  itName: string | null
  file: string | null
  ctStatus: string | null
  ctQty: number | null
  mqty: string | null
}

interface PcbRfqSearchResponse {
  result: boolean
  data: PcbPartnerOrder[]
  totalCount: number
  currentPage: number
  size: number
  offset: number
  message?: string
}

const STATUS_OPTIONS = ['협력사 견적요청', '협력사 견적완료']

const orders = ref<PcbPartnerOrder[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)
const statusFilter = ref('')
const searchQuery = ref('')

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchOrders = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    if (statusFilter.value) params.set('status', statusFilter.value)
    if (searchQuery.value.trim()) params.set('q', searchQuery.value.trim())
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/_search?${params}`)
    const json: PcbRfqSearchResponse = await res.json()
    orders.value = json.data ?? []
    totalCount.value = json.totalCount ?? 0
  } catch (e) {
    console.error('PCB RFQ 목록 조회 실패:', e)
  } finally {
    loading.value = false
  }
}

const applySearch = () => {
  currentPage.value = 1
  fetchOrders()
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchOrders()
}

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatPrice = (price: number | null) =>
  price != null ? `${price.toLocaleString('ko-KR')}원` : '-'

const resolveFileName = (file: string | null) => {
  if (!file) return ''
  const parts = file.split('/')
  return parts[parts.length - 1] ?? ''
}

const qtyDisplay = (order: PcbPartnerOrder) => {
  if (order.mqty) return order.mqty
  if (order.ctQty != null) return String(order.ctQty)
  return '-'
}

onMounted(fetchOrders)
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">PCB RFQ 내역</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
          PCB
        </span>
      </div>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
    </div>

    <!-- 검색/필터 -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <select
        v-model="statusFilter"
        @change="applySearch"
        class="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
      >
        <option value="">전체 상태</option>
        <option v-for="s in STATUS_OPTIONS" :key="s" :value="s">{{ s }}</option>
      </select>
      <input
        v-model="searchQuery"
        @keyup.enter="applySearch"
        type="text"
        :placeholder="isAdmin ? '견적번호 / 협력사명 검색' : '견적번호 검색'"
        class="w-64 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 placeholder-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
      />
      <button
        @click="applySearch"
        class="cursor-pointer rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
      >
        검색
      </button>
    </div>

    <!-- 테이블 -->
    <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-28">접수일</th>
            <th class="px-4 py-3 font-medium w-32">PCB 견적번호</th>
            <th v-if="isAdmin" class="px-4 py-3 font-medium w-40">협력사</th>
            <th class="px-4 py-3 font-medium">아이템 / 파일</th>
            <th class="px-4 py-3 font-medium text-center w-20">수량</th>
            <th class="px-4 py-3 font-medium text-right w-32">견적가</th>
            <th class="px-4 py-3 font-medium w-32">상태</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading">
            <td :colspan="isAdmin ? 7 : 6" class="px-4 py-12 text-center text-gray-400">로딩 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td :colspan="isAdmin ? 7 : 6" class="px-4 py-12 text-center text-gray-400">PCB 견적요청 내역이 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="order in orders"
            :key="order.id"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
          >
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">{{ formatDate(order.writeDate) }}</td>
            <td class="px-4 py-3">
              <router-link
                v-if="isAdmin"
                :to="{ name: 'PcbReviewDetail', params: { itId: order.itId } }"
                class="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Q{{ order.itId }}
              </router-link>
              <span v-else class="font-medium text-gray-900 dark:text-white">Q{{ order.itId }}</span>
            </td>
            <td v-if="isAdmin" class="px-4 py-3 text-gray-700 dark:text-gray-300">
              {{ order.partnerCompanyName || order.partnerMbNo }}
            </td>
            <td class="px-4 py-3">
              <div class="font-medium text-gray-900 dark:text-white">{{ order.itName || '-' }}</div>
              <div v-if="resolveFileName(order.file)" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400" style="word-break: break-all">
                {{ resolveFileName(order.file) }}
              </div>
            </td>
            <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{{ qtyDisplay(order) }}</td>
            <td class="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{{ formatPrice(order.price) }}</td>
            <td class="px-4 py-3">
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(order.status)">
                {{ order.status }}
              </span>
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
