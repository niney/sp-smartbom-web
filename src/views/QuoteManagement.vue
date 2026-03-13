<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'

const router = useRouter()

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

// --- 기존 spOrders 기반 타입/로직 (보존) ---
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

const fetchOrdersLegacy = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      caId: '41',
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    const res = await authFetch(`${searchServerUrl}/api/spOrders/_search?${params}`)
    const json: SearchResponse = await res.json()
    estimates.value = json.data.map((o) => ({
      id: o.ctId,
      itId: o.itId,
      status: o.itemEstimateStatus,
      expectedDelivery: '',
      totalAmount: o.ctPrice,
      finalAmount: o.ctPrice,
      itemCount: 0,
      writeDate: o.ctTime,
      modifyDate: o.ctTime,
      mbId: o.mbId,
      mbName: o.memberName,
      mbEmail: o.memberEmail,
      mbHp: o.memberHp,
    }))
    totalCount.value = json.totalCount
  } catch (e) {
    console.error('Failed to fetch orders:', e)
  } finally {
    loading.value = false
  }
}
// --- 기존 spOrders 기반 끝 ---

// --- spEstimates 기반 타입/로직 ---
interface Estimate {
  id: number
  itId: string
  itName: string
  status: string
  expectedDelivery: string
  totalAmount: number
  finalAmount: number
  itemCount: number
  writeDate: string
  modifyDate: string
  mbId: string
  mbName: string
  mbEmail: string
  mbHp: string
  mbTel: string
}

interface EstimateSearchResponse {
  result: boolean
  data: Estimate[]
  totalCount: number
  currentPage: number
  size: number
  offset: number
  message?: string
}

const estimates = ref<Estimate[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchEstimates = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    const res = await authFetch(`${searchServerUrl}/api/spEstimates/_search?${params}`)
    const json: EstimateSearchResponse = await res.json()
    estimates.value = json.data ?? []
    totalCount.value = json.totalCount ?? 0
  } catch (e) {
    console.error('Failed to fetch estimates:', e)
  } finally {
    loading.value = false
  }
}
// --- spEstimates 기반 끝 ---

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchEstimates()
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
  fetchEstimates()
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
            <th class="px-4 py-3 font-medium w-24">견적번호</th>
            <th class="px-4 py-3 font-medium w-70">고객 정보</th>
            <th class="px-4 py-3 font-medium">견적명</th>
            <th class="px-4 py-3 font-medium text-center">항목수</th>
            <th class="px-4 py-3 font-medium text-right">금액</th>
            <th class="px-4 py-3 font-medium">상태</th>
            <th class="px-4 py-3 font-medium">견적일</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="!loading && estimates.length === 0">
            <td colspan="7" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="est in estimates"
            :key="est.id"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
          >
            <td class="px-4 py-3 text-gray-900 font-medium dark:text-white">{{ est.id }}</td>
            <td class="px-4 py-3">
              <div class="leading-snug">
                <p class="font-medium text-gray-900 dark:text-white">{{ est.mbName || '-' }}</p>
                <p v-if="est.mbHp" class="text-gray-500 dark:text-gray-500">{{ est.mbHp }}</p>
                <p v-if="est.mbTel && est.mbTel !== est.mbHp" class="text-gray-500 dark:text-gray-500">{{ est.mbTel }}</p>
                <p v-if="!est.mbHp && !est.mbTel" class="text-gray-500 dark:text-gray-500">-</p>
                <p class="text-gray-500 dark:text-gray-500">{{ est.mbEmail || '-' }}</p>
              </div>
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              <div>{{ est.itName }}</div>
              <div class="mt-1 flex gap-1">
                <button
                  @click="router.push({ name: 'BomReview', params: { itId: est.itId } })"
                  class="cursor-pointer rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  상세보기
                </button>
                <button
                  @click="openEstimate(est.itId)"
                  class="cursor-pointer rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  견적서
                </button>
              </div>
            </td>
            <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{{ est.itemCount ?? 0 }}</td>
            <td class="px-4 py-3 text-right">
              <div class="leading-snug">
                <p class="text-gray-900 dark:text-white">{{ formatPrice(est.totalAmount || 0) }}원</p>
                <p v-if="est.finalAmount && est.finalAmount !== est.totalAmount" class="text-xs text-gray-500 dark:text-gray-400">최종 {{ formatPrice(est.finalAmount) }}원</p>
              </div>
            </td>
            <td class="px-4 py-3">
              <span class="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                {{ est.status?.toUpperCase() }}
              </span>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">{{ formatDate(est.writeDate) }}</td>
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
