<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import type { EstimateDoc, EstimateDocSearchResponse } from './RfqHistory.types'

const router = useRouter()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const orders = ref<EstimateDoc[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)

// 검색 필터
const searchQuery = ref('')
const searchStatus = ref('')

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchOrders = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    if (searchQuery.value) params.set('q', searchQuery.value)
    if (searchStatus.value) params.set('status', searchStatus.value)

    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/estimates/_search?${params}`)
    const json: EstimateDocSearchResponse = await res.json()
    orders.value = json.data || []
    totalCount.value = json.totalCount || 0
  } catch (e) {
    console.error('Failed to fetch partner orders:', e)
  } finally {
    loading.value = false
  }
}

// 그룹화
interface OrderGroup {
  estimateDocumentId: number
  itName: string
  itId: string
  writeDate: string | null
  partnerCount: number
  orders: EstimateDoc[]
}

const groupedOrders = computed<OrderGroup[]>(() => {
  const map = new Map<number, OrderGroup>()
  for (const order of orders.value) {
    const existing = map.get(order.estimateDocumentId)
    if (existing) {
      existing.orders.push(order)
      existing.partnerCount++
    } else {
      map.set(order.estimateDocumentId, {
        estimateDocumentId: order.estimateDocumentId,
        itName: order.itName || order.itId,
        itId: order.itId,
        writeDate: order.writeDate,
        partnerCount: 1,
        orders: [order],
      })
    }
  }
  return Array.from(map.values())
})

// 접기/펼치기 (기본: 모두 펼침)
const expandedGroups = ref(new Set<number>())

watch(groupedOrders, (groups) => {
  const newSet = new Set<number>()
  for (const g of groups) newSet.add(g.estimateDocumentId)
  expandedGroups.value = newSet
}, { immediate: true })

const toggleGroup = (id: number) => {
  if (expandedGroups.value.has(id)) {
    expandedGroups.value.delete(id)
  } else {
    expandedGroups.value.add(id)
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

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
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

const partnerPhone = (order: EstimateDoc) => {
  const hp = order.partnerHp
  const tel = order.partnerTel
  if (!hp && !tel) return null
  if (!hp) return tel
  return hp
}

const goToDetail = (order: EstimateDoc) => {
  router.push({ name: 'RfqDetail', params: { id: order.id } })
}

const goToBomReview = (group: OrderGroup) => {
  router.push({ name: 'BomReview', params: { itId: group.itId } })
}

const goToComparison = (group: OrderGroup, event: Event) => {
  event.stopPropagation()
  router.push({ name: 'QuoteComparison', params: { id: group.estimateDocumentId } })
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
        v-model="searchQuery"
        type="text"
        placeholder="검색어"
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
            <th class="px-4 py-3 font-medium w-8"></th>
            <th class="px-4 py-3 font-medium min-w-60">아이템명</th>
            <th class="px-4 py-3 font-medium min-w-40">협력사</th>
            <th class="px-4 py-3 font-medium min-w-32">상태</th>
            <th class="px-4 py-3 font-medium min-w-20 text-center">항목 수</th>
            <th class="px-4 py-3 font-medium min-w-24 text-right">금액</th>
            <th class="px-4 py-3 font-medium min-w-28">납기일</th>
            <th class="px-4 py-3 font-medium min-w-28">요청일</th>
            <th class="px-4 py-3 font-medium min-w-16 text-center">비교</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="9" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td colspan="9" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <template v-else v-for="group in groupedOrders" :key="group.estimateDocumentId">
            <!-- 그룹 헤더 -->
            <tr
              class="bg-gray-50/70 hover:bg-gray-100 cursor-pointer transition-colors border-t border-gray-200 dark:bg-gray-800/50 dark:hover:bg-gray-700/50 dark:border-gray-700"
              @click="goToBomReview(group)"
            >
              <td class="px-4 py-3 text-gray-400">
                <svg
                  class="h-4 w-4 transition-transform cursor-pointer"
                  :class="expandedGroups.has(group.estimateDocumentId) ? 'rotate-90' : ''"
                  fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
                  @click.stop="toggleGroup(group.estimateDocumentId)"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </td>
              <td class="px-4 py-3" colspan="2">
                <span class="font-semibold text-gray-900 dark:text-white">{{ group.itName }}</span>
                <span class="ml-2 text-xs text-gray-500 dark:text-gray-400">협력사 {{ group.partnerCount }}개</span>
              </td>
              <td class="px-4 py-3" colspan="4"></td>
              <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                {{ formatDate(group.writeDate) }}
              </td>
              <td class="px-4 py-3 text-center">
                <button
                  @click="goToComparison(group, $event)"
                  class="inline-flex items-center justify-center rounded-md p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors dark:hover:text-indigo-400 dark:hover:bg-indigo-900/30"
                  title="견적 비교"
                >
                  <font-awesome-icon icon="scale-balanced" class="h-4 w-4" />
                </button>
              </td>
            </tr>
            <!-- 서브행 -->
            <template v-if="expandedGroups.has(group.estimateDocumentId)">
              <tr
                v-for="order in group.orders"
                :key="order.id"
                class="hover:bg-gray-50 cursor-pointer transition-colors border-b border-gray-100 dark:hover:bg-gray-800 dark:border-gray-700/60"
                @click="goToDetail(order)"
              >
                <td class="px-4 py-3"></td>
                <td class="px-4 py-3"></td>
                <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
                  <div class="font-medium">{{ order.partnerName || '-' }}</div>
                  <div v-if="order.partnerEmail" class="text-xs text-gray-500 dark:text-gray-400">{{ order.partnerEmail }}</div>
                  <div v-if="partnerPhone(order)" class="text-xs text-gray-500 dark:text-gray-400">{{ partnerPhone(order) }}</div>
                </td>
                <td class="px-4 py-3">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                    :class="statusStyle(order.status)"
                  >
                    {{ order.status || '-' }}
                  </span>
                </td>
                <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">
                  {{ order.partnerItemCount ?? order.itemCount }}
                </td>
                <td class="px-4 py-3 text-right text-gray-900 dark:text-white">
                  {{ formatPrice(order.estimatePrice) }}
                </td>
                <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                  {{ formatDate(order.partnerDeliveryDate) }}
                </td>
                <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                  {{ formatDate(order.writeDate) }}
                </td>
                <td class="px-4 py-3"></td>
              </tr>
            </template>
          </template>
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
