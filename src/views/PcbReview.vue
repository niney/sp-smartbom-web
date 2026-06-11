<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { resolveFileName } from '../types/pcbCart'
import PcbEstimatePrintModal from '../components/pcb/PcbEstimatePrintModal.vue'

const router = useRouter()

const estimateModalOpen = ref(false)
const estimateModalItId = ref('')

const openEstimateModal = (itId: string) => {
  estimateModalItId.value = itId
  estimateModalOpen.value = true
}
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

interface ShopCart {
  ctId: number
  odId: number
  mbId: string
  itId: string
  itName: string
  ctPrice: number
  ctPoint: number
  ctStatus: string
  ctOption: string
  ctQty: number
  ctTime: string
  itemMaker: string
  itemModel: string
  itemBrand: string
  itemPrice: number
  itemImg1: string
  file: string | null
  itemCompanyName: string
  itemMemberName: string
  itemMemberTel: string
  itemMemberMail: string
  itemEta: string
  itemEstimateStatus: string
  memberNo: number
  memberName: string
  memberNick: string
  memberEmail: string
  memberTel: string
  memberHp: string
}

interface CartSearchResponse {
  result: boolean
  data: ShopCart[]
  totalCount: number
  currentPage: number
  size: number
  offset: number
  message?: string
}

const carts = ref<ShopCart[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchCarts = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    const res = await authFetch(`${searchServerUrl}/api/g5ShopCarts/_search?${params}`)
    const json: CartSearchResponse = await res.json()
    carts.value = json.data ?? []
    totalCount.value = json.totalCount ?? 0
  } catch (e) {
    console.error('Failed to fetch shop carts:', e)
  } finally {
    loading.value = false
  }
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchCarts()
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatPrice = (price: number) => price.toLocaleString('ko-KR')

onMounted(fetchCarts)
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">PCB 검토</h1>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
    </div>

    <!-- 테이블 -->
    <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-24">장바구니ID</th>
            <th class="px-4 py-3 font-medium w-24">주문번호</th>
            <th class="px-4 py-3 font-medium w-60">회원 정보</th>
            <th class="px-4 py-3 font-medium">아이템</th>
            <th class="px-4 py-3 font-medium text-center w-16">수량</th>
            <th class="px-4 py-3 font-medium text-right w-32">가격</th>
            <th class="px-4 py-3 font-medium w-28">견적상태</th>
            <th class="px-4 py-3 font-medium w-28">등록일</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="!loading && carts.length === 0">
            <td colspan="8" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="cart in carts"
            :key="cart.ctId"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
          >
            <td class="px-4 py-3 text-gray-900 font-medium dark:text-white">{{ cart.ctId }}</td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">{{ cart.odId || '-' }}</td>
            <td class="px-4 py-3">
              <div class="leading-snug">
                <p class="font-medium text-gray-900 dark:text-white">{{ cart.memberName || cart.mbId || '-' }}</p>
                <p v-if="cart.memberHp" class="text-gray-500 dark:text-gray-500">{{ cart.memberHp }}</p>
                <p v-if="cart.memberTel && cart.memberTel !== cart.memberHp" class="text-gray-500 dark:text-gray-500">{{ cart.memberTel }}</p>
                <p v-if="!cart.memberHp && !cart.memberTel" class="text-gray-500 dark:text-gray-500">-</p>
                <p class="text-gray-500 dark:text-gray-500">{{ cart.memberEmail || '-' }}</p>
              </div>
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              <div class="font-medium">
                <a
                  v-if="cart.file"
                  :href="`${samplepcbUrl}${cart.file}`"
                  target="_blank"
                  rel="noopener"
                  class="text-indigo-600 hover:underline dark:text-indigo-400"
                  style="word-break: break-all"
                >{{ resolveFileName(cart.file) }}</a>
                <span v-else class="text-gray-900 dark:text-white">{{ cart.itName || '-' }}</span>
              </div>
              <div v-if="cart.itemMaker || cart.itemModel" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {{ [cart.itemMaker, cart.itemModel].filter(Boolean).join(' / ') }}
              </div>
              <div v-if="cart.itemCompanyName" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                {{ cart.itemCompanyName }}
              </div>
              <div class="mt-1 flex gap-1">
                <button
                  @click="router.push({ name: 'PcbReviewDetail', params: { itId: cart.itId } })"
                  class="cursor-pointer rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  상세보기
                </button>
                <button
                  @click="openEstimateModal(cart.itId)"
                  class="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
                >
                  견적서
                </button>
              </div>
            </td>
            <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{{ cart.ctQty ?? 0 }}</td>
            <td class="px-4 py-3 text-right">
              <p class="text-gray-900 dark:text-white">{{ formatPrice(cart.ctPrice || 0) }}원</p>
              <p v-if="cart.itemPrice && cart.itemPrice !== cart.ctPrice" class="text-xs text-gray-500 dark:text-gray-400">단가 {{ formatPrice(cart.itemPrice) }}원</p>
            </td>
            <td class="px-4 py-3">
              <span v-if="cart.itemEstimateStatus" class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(cart.itemEstimateStatus)">
                {{ cart.itemEstimateStatus }}
              </span>
              <span v-else class="text-gray-400">-</span>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">{{ formatDate(cart.ctTime) }}</td>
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

    <!-- 견적서 인쇄 모달 -->
    <PcbEstimatePrintModal
      :is-open="estimateModalOpen"
      :it-id="estimateModalItId"
      @close="estimateModalOpen = false"
    />
  </div>
</template>
