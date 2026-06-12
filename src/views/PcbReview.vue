<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { resolveFileName } from '../types/pcbCart'
import PcbEstimatePrintModal from '../components/pcb/PcbEstimatePrintModal.vue'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { useToast } from '../composables/useToast'

const router = useRouter()
const { showToast } = useToast()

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
  partnerOrderCount: number
  orderDocCount: number
  selectedCount: number
}

const hasPartnerData = (cart: ShopCart) =>
  (cart.partnerOrderCount ?? 0) > 0 || (cart.orderDocCount ?? 0) > 0

// 견적완료인데 선정 협력사가 없으면 직접 처리(직접 가격설정 또는 수동 완료) 건
const isDirectProcessed = (cart: ShopCart) =>
  cart.itemEstimateStatus === '견적완료' && (cart.selectedCount ?? 0) === 0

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
const selectedItIds = ref<Set<string>>(new Set())
const deleting = ref(false)

const confirmStage = ref<0 | 1 | 2>(0)
const pendingDeleteTargets = ref<string[]>([])
const pendingHasPartnerData = ref(false)

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const allSelectedOnPage = computed(() =>
  carts.value.length > 0 && carts.value.every(c => selectedItIds.value.has(c.itId))
)

const toggleSelectAll = () => {
  if (allSelectedOnPage.value) {
    carts.value.forEach(c => selectedItIds.value.delete(c.itId))
  } else {
    carts.value.forEach(c => selectedItIds.value.add(c.itId))
  }
  selectedItIds.value = new Set(selectedItIds.value)
}

const toggleSelect = (itId: string) => {
  if (selectedItIds.value.has(itId)) selectedItIds.value.delete(itId)
  else selectedItIds.value.add(itId)
  selectedItIds.value = new Set(selectedItIds.value)
}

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
    selectedItIds.value = new Set()
  } catch (e) {
    console.error('Failed to fetch shop carts:', e)
  } finally {
    loading.value = false
  }
}

const openDeleteSelected = () => {
  const targets = Array.from(selectedItIds.value)
  if (targets.length === 0) return
  pendingDeleteTargets.value = targets
  pendingHasPartnerData.value = carts.value.some(
    c => selectedItIds.value.has(c.itId) && hasPartnerData(c),
  )
  confirmStage.value = 1
}

const confirmDialogTitle = computed(() => {
  if (confirmStage.value === 2) return '협력사 이력 포함 — 최종 확인'
  const count = pendingDeleteTargets.value.length
  return `${count}개 PCB 견적 삭제`
})

const confirmDialogMessage = computed(() => {
  if (confirmStage.value === 2) {
    const partnerCount = new Set(
      carts.value
        .filter(c => pendingDeleteTargets.value.includes(c.itId) && hasPartnerData(c))
        .map(c => c.itId),
    ).size
    return `협력사 견적요청/발주 이력이 있는 ${partnerCount}건이 포함되어 있습니다.\n협력사 견적·발주서·선적 데이터까지 함께 영구 삭제됩니다.\n되돌릴 수 없습니다.`
  }
  const count = pendingDeleteTargets.value.length
  return `선택한 ${count}개 PCB 견적과 연관된 장바구니/주문 데이터를 함께 삭제합니다.\n되돌릴 수 없습니다. 계속하시겠습니까?`
})

const confirmDialogConfirmLabel = computed(() =>
  confirmStage.value === 2 ? '강제 삭제' : '삭제',
)

const onConfirmDialogClose = () => {
  if (deleting.value) return
  confirmStage.value = 0
  pendingDeleteTargets.value = []
  pendingHasPartnerData.value = false
}

const onConfirmDialogConfirm = async () => {
  if (confirmStage.value === 1 && pendingHasPartnerData.value) {
    confirmStage.value = 2
    return
  }
  await executeDelete()
}

const executeDelete = async () => {
  const targets = pendingDeleteTargets.value
  if (targets.length === 0) return

  deleting.value = true
  try {
    const results = await Promise.allSettled(
      targets.map(itId =>
        authFetch(`${searchServerUrl}/api/g5ShopCarts/byItId/${encodeURIComponent(itId)}`, { method: 'DELETE' })
          .then(async res => {
            const json = await res.json().catch(() => ({ result: false, message: 'invalid response' }))
            if (!json.result) throw new Error(json.message || '삭제 실패')
            return itId
          })
      )
    )

    const succeeded = results.filter(r => r.status === 'fulfilled').length
    const failed = results.length - succeeded
    if (failed === 0) {
      showToast(`${succeeded}개 PCB 견적을 삭제했습니다.`, 'success')
    } else if (succeeded === 0) {
      const reason = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined
      showToast(`삭제 실패: ${reason?.reason?.message || '알 수 없는 오류'}`, 'error')
    } else {
      showToast(`성공 ${succeeded}건 / 실패 ${failed}건`, 'error')
    }
    await fetchCarts()
  } catch (e) {
    console.error('Failed to delete pcb carts:', e)
    showToast('삭제 처리 중 오류가 발생했습니다.', 'error')
  } finally {
    deleting.value = false
    confirmStage.value = 0
    pendingDeleteTargets.value = []
    pendingHasPartnerData.value = false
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
      <div class="flex items-center gap-3">
        <button
          v-if="selectedItIds.size > 0"
          @click="openDeleteSelected"
          :disabled="deleting"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors
            border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed
            dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
          </svg>
          {{ deleting ? '삭제 중...' : `선택 삭제 (${selectedItIds.size})` }}
        </button>
        <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
      </div>
    </div>

    <!-- 테이블 -->
    <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-10">
              <input
                type="checkbox"
                :checked="allSelectedOnPage"
                :disabled="carts.length === 0"
                @change="toggleSelectAll"
                class="cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </th>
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
            <td colspan="9" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="cart in carts"
            :key="cart.ctId"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            :class="{ 'bg-indigo-50/40 dark:bg-indigo-500/10': selectedItIds.has(cart.itId) }"
          >
            <td class="px-4 py-3">
              <input
                type="checkbox"
                :checked="selectedItIds.has(cart.itId)"
                @change="toggleSelect(cart.itId)"
                class="cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </td>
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
              <span
                v-if="isDirectProcessed(cart)"
                class="ml-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                title="협력사 선정 없이 완료 처리된 견적입니다."
              >직접</span>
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

    <ConfirmDialog
      :is-open="confirmStage > 0"
      :title="confirmDialogTitle"
      :message="confirmDialogMessage"
      :confirm-label="confirmDialogConfirmLabel"
      variant="danger"
      :submitting="deleting"
      @close="onConfirmDialogClose"
      @confirm="onConfirmDialogConfirm"
    />

    <ToastMessage />
  </div>
</template>
