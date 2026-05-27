<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { getBomFileDownloadUrl } from '../services/uploadService'
import { statusStyle } from '../utils/statusStyle'

interface PartnerOrderFile {
  id: number
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType: string | null
}

interface PartnerOrder {
  id: number
  mbNo: number
  partnerName: string | null
  status: string | null
  orderPrice: number | null
  memo: string | null
  deliveryDate: string | null
  paymentTerms: string | null
  remittedAt: string | null
  files: PartnerOrderFile[] | null
  writeDate: string | null
}

interface EstimateWithOrders {
  id: number
  itId: string
  itName: string
  status: string
  totalAmount: number
  finalAmount: number
  itemCount: number
  writeDate: string
  mbName: string | null
  partnerOrders: PartnerOrder[]
}

interface SearchResponse {
  result: boolean
  data: EstimateWithOrders[]
  totalCount: number
}

const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const orders = ref<EstimateWithOrders[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)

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

    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/_searchWithPartnerOrders?${params}`)
    const json: SearchResponse = await res.json()
    orders.value = json.data || []
    totalCount.value = json.totalCount || 0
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

const formatFileSize = (size: number) => {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

const filesPopoverDocId = ref<number | null>(null)

const toggleFilesPopover = (docId: number) => {
  filesPopoverDocId.value = filesPopoverDocId.value === docId ? null : docId
}

const closeFilesPopover = () => {
  filesPopoverDocId.value = null
}

const goToDetail = (doc: EstimateWithOrders) => {
  router.push({ name: 'PurchaseOrderDetail', params: { itId: doc.itId } })
}

const onDocumentClick = () => {
  if (filesPopoverDocId.value !== null) closeFilesPopover()
}

onMounted(() => {
  fetchOrders()
  document.addEventListener('click', onDocumentClick)
})

onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
})
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">발주 내역</h1>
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
        <option value="발주">발주</option>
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
            <th class="px-4 py-3 font-medium min-w-60">견적명</th>
            <th class="px-4 py-3 font-medium min-w-32">상태</th>
            <th class="px-4 py-3 font-medium min-w-24 text-right">금액</th>
            <th class="px-4 py-3 font-medium min-w-32">결제조건</th>
            <th class="px-4 py-3 font-medium min-w-32">송금</th>
            <th class="px-4 py-3 font-medium min-w-16 text-center">첨부</th>
            <th class="px-4 py-3 font-medium min-w-28">납기일</th>
            <th class="px-4 py-3 font-medium min-w-28">발주일</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="8" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td colspan="8" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="doc in orders"
            :key="doc.id"
            class="hover:bg-gray-50 cursor-pointer transition-colors border-b border-gray-100 dark:hover:bg-gray-800 dark:border-gray-700/60"
            @click="goToDetail(doc)"
          >
            <td class="px-4 py-3 font-medium text-gray-900 dark:text-white">
              {{ doc.itName || doc.itId }}
            </td>
            <td class="px-4 py-3">
              <span
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                :class="statusStyle(doc.partnerOrders?.[0]?.status || doc.status)"
              >
                {{ doc.partnerOrders?.[0]?.status || doc.status || '-' }}
              </span>
            </td>
            <td class="px-4 py-3 text-right text-gray-900 dark:text-white">
              {{ formatPrice(doc.partnerOrders?.[0]?.orderPrice) }}
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              <span v-if="doc.partnerOrders?.[0]?.paymentTerms" class="text-xs">{{ doc.partnerOrders[0].paymentTerms }}</span>
              <span v-else class="text-gray-400">-</span>
            </td>
            <td class="px-4 py-3">
              <span
                v-if="doc.partnerOrders?.[0]?.remittedAt"
                class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                :title="`송금완료: ${formatDate(doc.partnerOrders[0].remittedAt)}`"
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                송금완료
              </span>
              <span
                v-else-if="doc.partnerOrders?.[0]"
                class="inline-block rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
              >
                미송금
              </span>
              <span v-else class="text-gray-400">-</span>
            </td>
            <td class="px-4 py-3 text-center relative" @click.stop>
              <button
                v-if="doc.partnerOrders?.[0]?.files && doc.partnerOrders[0].files.length > 0"
                type="button"
                class="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-indigo-600 dark:text-gray-300 dark:hover:text-indigo-400 cursor-pointer"
                @click.stop="toggleFilesPopover(doc.id)"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
                {{ doc.partnerOrders[0].files.length }}
              </button>
              <span v-else class="text-gray-300 dark:text-gray-600">-</span>

              <div
                v-if="filesPopoverDocId === doc.id && doc.partnerOrders?.[0]?.files && doc.partnerOrders[0].files.length > 0"
                class="absolute right-2 top-full mt-1 z-20 w-72 rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800 text-left"
                @click.stop
              >
                <div class="flex items-center justify-between px-3 py-2 border-b border-gray-100 dark:border-gray-700">
                  <span class="text-xs font-medium text-gray-700 dark:text-gray-200">첨부파일 {{ doc.partnerOrders[0].files.length }}건</span>
                  <button
                    class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
                    @click="closeFilesPopover"
                  >
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <ul class="max-h-60 overflow-auto py-1">
                  <li v-for="file in doc.partnerOrders[0].files" :key="file.id">
                    <a
                      :href="getBomFileDownloadUrl(file.pathToken)"
                      :download="file.originFileName"
                      target="_blank"
                      rel="noopener"
                      class="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700/50 text-gray-700 dark:text-gray-200 hover:text-indigo-600 dark:hover:text-indigo-400"
                      :title="file.originFileName"
                    >
                      <span class="inline-flex items-center gap-1.5 text-xs truncate">
                        <svg class="w-3 h-3 shrink-0 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                          <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                        </svg>
                        <span class="truncate">{{ file.originFileName }}</span>
                      </span>
                      <span class="text-[11px] text-gray-400 shrink-0">{{ formatFileSize(file.size) }}</span>
                    </a>
                  </li>
                </ul>
              </div>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              {{ formatDate(doc.partnerOrders?.[0]?.deliveryDate ?? null) }}
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">
              {{ formatDate(doc.writeDate) }}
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
