<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'

const router = useRouter()

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

interface Order {
  ctId: number
  ctOption: string
  itemEstimateStatus: string
  ctTime: string
  ctQty: number
  ctPrice: number
  itId: string
  itName: string
  itemBrand: string
  itemMaker: string
  itemModel: string
  mbId: string
  memberName: string
  memberEmail: string
  memberHp: string
  odId: number
}

interface SearchResponse {
  currentPage: number
  data: Order[]
  totalCount: number
  size: number
  result: boolean
}

const orders = ref<Order[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchOrders = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      caId: '41',
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    const res = await authFetch(`${searchServerUrl}/api/spOrders/_search?${params}`)
    const json: SearchResponse = await res.json()
    orders.value = json.data
    totalCount.value = json.totalCount
  } catch (e) {
    console.error('Failed to fetch orders:', e)
  } finally {
    loading.value = false
  }
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchOrders()
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatPrice = (price: number) => {
  return price.toLocaleString('ko-KR')
}

const openEstimate = (itId: string) => {
  const width = 1200
  const height = 800
  const left = window.screenX + (window.outerWidth - width) / 2
  const top = window.screenY + (window.outerHeight - height) / 2
  window.open(`${samplepcbUrl}/shop/estimate_form.php?it_id=${itId}`, '_blank', `width=${width},height=${height},left=${left},top=${top}`)
}

onMounted(() => {
  fetchOrders()
})
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">견적관리</h1>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
    </div>

    <!-- 테이블 -->
    <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-44">주문번호</th>
            <th class="px-4 py-3 font-medium w-70">고객 정보</th>
            <th class="px-4 py-3 font-medium">견적명</th>
            <th class="px-4 py-3 font-medium text-right">수량/금액</th>
            <th class="px-4 py-3 font-medium">상태</th>
            <th class="px-4 py-3 font-medium">견적일</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="!loading && orders.length === 0">
            <td colspan="6" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="order in orders"
            :key="order.ctId"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
          >
            <td class="px-4 py-3 text-gray-900 font-medium dark:text-white">{{ order.odId }}</td>
            <td class="px-4 py-3">
              <div class="leading-snug">
                <p class="font-medium text-gray-900 dark:text-white">{{ order.memberName || '-' }}</p>
                <p class="text-gray-500 dark:text-gray-500">{{ order.memberHp || '-' }}</p>
                <p class="text-gray-500 dark:text-gray-500">{{ order.memberEmail || '-' }}</p>
              </div>
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              <div>{{ order.itName }}</div>
              <div class="mt-1 flex gap-1">
                <button
                  @click="router.push({ name: 'BomReview', params: { itId: order.itId } })"
                  class="cursor-pointer rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  상세보기
                </button>
                <button
                  @click="openEstimate(order.itId)"
                  class="cursor-pointer rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  견적서
                </button>
              </div>
            </td>
            <td class="px-4 py-3 text-right">
              <div class="leading-snug">
                <p class="text-gray-900 dark:text-white">{{ order.ctQty }}개</p>
                <p class="text-gray-500 dark:text-gray-400">{{ formatPrice(order.ctPrice) }}원</p>
              </div>
            </td>
            <td class="px-4 py-3">
              <span class="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                {{ order.itemEstimateStatus }}
              </span>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">{{ formatDate(order.ctTime) }}</td>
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
