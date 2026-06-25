<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import type { EstimateDoc, EstimateDocSearchResponse, PartnerEstimate } from './RfqHistory.types'

const router = useRouter()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

// 기본 협력사 (Digikey, UniKeyIC, Mouser, 샘플피씨비) - 정렬 끝, 기본 접힘
const DEFAULT_PARTNER_MB_NOS = new Set([6035, 6036, 6253, 6045])

const isDefaultPartner = (p: PartnerEstimate) => DEFAULT_PARTNER_MB_NOS.has(p.mbNo)

const regularPartners = (doc: EstimateDoc) =>
  (doc.partnerEstimates || []).filter((p) => !isDefaultPartner(p))

const defaultPartners = (doc: EstimateDoc) =>
  (doc.partnerEstimates || []).filter(isDefaultPartner)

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

    const res = await authFetch(`${searchServerUrl}/api/spEstimates/_searchWithPartners?${params}`)
    const json: EstimateDocSearchResponse = await res.json()
    orders.value = json.data || []
    totalCount.value = json.totalCount || 0
  } catch (e) {
    console.error('Failed to fetch orders:', e)
  } finally {
    loading.value = false
  }
}

// 접기/펼치기 (기본: 모두 펼침)
const expandedGroups = ref(new Set<number>())

watch(orders, (docs) => {
  const newSet = new Set<number>()
  for (const doc of docs) newSet.add(doc.id)
  expandedGroups.value = newSet
}, { immediate: true })

const toggleGroup = (id: number) => {
  if (expandedGroups.value.has(id)) {
    expandedGroups.value.delete(id)
  } else {
    expandedGroups.value.add(id)
  }
}

// 기본 협력사 접기/펼치기 (기본: 모두 접힘)
const expandedDefaultPartners = ref(new Set<number>())

const toggleDefaultPartners = (id: number) => {
  if (expandedDefaultPartners.value.has(id)) {
    expandedDefaultPartners.value.delete(id)
  } else {
    expandedDefaultPartners.value.add(id)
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

const goToDetail = (partner: PartnerEstimate) => {
  router.push({ name: 'RfqDetail', params: { id: partner.id } })
}

const goToBomReview = (doc: EstimateDoc) => {
  router.push({ name: 'BomReview', params: { itId: doc.itId } })
}

const goToComparison = (doc: EstimateDoc, event: Event) => {
  event.stopPropagation()
  router.push({ name: 'BomReview', params: { itId: doc.itId }, query: { tab: 'comparison' } })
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
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="8" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td colspan="8" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <template v-else v-for="doc in orders" :key="doc.id">
            <!-- 그룹 헤더 -->
            <tr
              class="bg-gray-50/70 hover:bg-gray-100 cursor-pointer transition-colors border-t border-gray-200 dark:bg-gray-800/50 dark:hover:bg-gray-700/50 dark:border-gray-700"
              @click="goToBomReview(doc)"
            >
              <td class="px-4 py-3 text-gray-400">
                <svg
                  class="h-4 w-4 transition-transform cursor-pointer"
                  :class="expandedGroups.has(doc.id) ? 'rotate-90' : ''"
                  fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
                  @click.stop="toggleGroup(doc.id)"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </td>
              <td class="px-4 py-3">
                <div class="flex items-center justify-between">
                  <span>
                    <span class="font-semibold text-gray-900 dark:text-white">{{ doc.itName || doc.itId }}</span>
                    <span class="ml-2 text-xs text-gray-500 dark:text-gray-400">협력사 {{ doc.partnerEstimates?.length || 0 }}개</span>
                  </span>
                  <button
                    @click="goToComparison(doc, $event)"
                    class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors dark:hover:text-indigo-400 dark:hover:bg-indigo-900/30"
                    title="견적 비교"
                  >
                    <font-awesome-icon icon="scale-balanced" class="h-3.5 w-3.5" />
                    <span>비교</span>
                  </button>
                </div>
              </td>
              <td class="px-4 py-3"></td>
              <td class="px-4 py-3">
                <span
                  class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                  :class="statusStyle(doc.status)"
                >
                  {{ doc.status || '-' }}
                </span>
              </td>
              <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">
                {{ doc.itemCount }}
              </td>
              <td class="px-4 py-3"></td>
              <td class="px-4 py-3"></td>
              <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                {{ formatDate(doc.writeDate) }}
              </td>
            </tr>
            <!-- 서브행: 협력사 견적서 -->
            <template v-if="expandedGroups.has(doc.id)">
              <!-- 일반 협력사 -->
              <tr
                v-for="partner in regularPartners(doc)"
                :key="partner.id"
                class="hover:bg-gray-50 cursor-pointer transition-colors border-b border-gray-100 dark:hover:bg-gray-800 dark:border-gray-700/60"
                @click="goToDetail(partner)"
              >
                <td class="px-4 py-3"></td>
                <td class="px-4 py-3"></td>
                <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
                  <div class="font-medium">{{ partner.partnerName || '-' }}</div>
                </td>
                <td class="px-4 py-3">
                  <span
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                    :class="statusStyle(partner.status || '')"
                  >
                    {{ partner.status || '-' }}
                  </span>
                </td>
                <td class="px-4 py-3"></td>
                <td class="px-4 py-3 text-right text-gray-900 dark:text-white">
                  {{ formatPrice(partner.estimatePrice) }}
                </td>
                <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                  {{ formatDate(partner.deliveryDate) }}
                </td>
                <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                  {{ formatDate(partner.writeDate) }}
                </td>
              </tr>
              <!-- 기본 협력사 토글 -->
              <tr
                v-if="defaultPartners(doc).length > 0"
                class="hover:bg-gray-50 cursor-pointer transition-colors border-b border-gray-100 dark:hover:bg-gray-800 dark:border-gray-700/60"
                @click="toggleDefaultPartners(doc.id)"
              >
                <td colspan="8" class="px-4 py-2 pl-12 text-xs text-gray-500 dark:text-gray-400">
                  <svg
                    class="inline h-3 w-3 mr-1 transition-transform"
                    :class="expandedDefaultPartners.has(doc.id) ? 'rotate-90' : ''"
                    fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                  기본 협력사 {{ defaultPartners(doc).length }}개 {{ expandedDefaultPartners.has(doc.id) ? '숨기기' : '보기' }}
                </td>
              </tr>
              <!-- 기본 협력사 -->
              <template v-if="expandedDefaultPartners.has(doc.id)">
                <tr
                  v-for="partner in defaultPartners(doc)"
                  :key="partner.id"
                  class="hover:bg-gray-50 cursor-pointer transition-colors border-b border-gray-100 bg-gray-50/40 dark:hover:bg-gray-800 dark:border-gray-700/60 dark:bg-gray-800/30"
                  @click="goToDetail(partner)"
                >
                  <td class="px-4 py-3"></td>
                  <td class="px-4 py-3"></td>
                  <td class="px-4 py-3 text-gray-600 dark:text-gray-400">
                    <div class="font-medium">{{ partner.partnerName || '-' }}</div>
                  </td>
                  <td class="px-4 py-3">
                    <span
                      class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                      :class="statusStyle(partner.status || '')"
                    >
                      {{ partner.status || '-' }}
                    </span>
                  </td>
                  <td class="px-4 py-3"></td>
                  <td class="px-4 py-3 text-right text-gray-900 dark:text-white">
                    {{ formatPrice(partner.estimatePrice) }}
                  </td>
                  <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                    {{ formatDate(partner.deliveryDate) }}
                  </td>
                  <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
                    {{ formatDate(partner.writeDate) }}
                  </td>
                </tr>
              </template>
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
