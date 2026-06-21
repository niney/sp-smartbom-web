<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { moneyWithSub } from '../utils/currency'
import PcbEstimatePrintModal from '../components/pcb/PcbEstimatePrintModal.vue'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { useToast } from '../composables/useToast'

const router = useRouter()
const { showToast } = useToast()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

interface G5ShopOrder {
  odId: number
  mbId: string
  odName: string
  odEmail: string
  odTel: string
  odHp: string
  odStatus: string
  odSettleCase: string
  odCartPrice: number
  odReceiptPrice: number
  odCancelPrice: number
  odRefundPrice: number
  odSendCost: number
  odDeliveryCompany: string
  odInvoice: string
  odInvoiceTime: string
  odTime: string
  memberNo: number
  memberName: string
  memberNick: string
  memberEmail: string
  memberTel: string
  memberHp: string
  itId: string
  purchaseStatus?: string | null // 관리자 발주 상태(parent=0). null=미발주
}

interface OrderSearchResponse {
  result: boolean
  data: G5ShopOrder[]
  totalCount: number
  currentPage: number
  size: number
  offset: number
  message?: string
}

// 주문 대기(선정 완료) 섹션 — PCB 견적내역의 선정 완료 그룹과 동일 형태
interface SelectedPartnerOrder {
  id: number
  partnerMbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  status: string
  price: number | null
  currency?: string | null
  priceOriginal?: number | null
  subCurrency?: string | null
  subPriceOriginal?: number | null
}
interface SelectedRfqGroup {
  itId: string
  itName: string | null
  file: string | null
  ctQty: number | null
  mqty: string | null
  latestWriteDate: string | null
  partnerOrders: SelectedPartnerOrder[]
  purchaseStatus?: string | null // 관리자 발주 상태(parent=0). null=미발주
}

const orders = ref<G5ShopOrder[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)
const searchQuery = ref('')
const searchStatus = ref('')
const selectedOdIds = ref<Set<number>>(new Set())
const deleting = ref(false)

const confirmStage = ref<0 | 1 | 2>(0)
const pendingDeleteTargets = ref<number[]>([])
const pendingHasPaid = ref(false)

const estimateModalOpen = ref(false)
const estimateModalItId = ref('')

const openEstimateModal = (itId: string) => {
  estimateModalItId.value = itId
  estimateModalOpen.value = true
}

// 주문 대기(선정 완료, 미주문) — 견적내역 선정완료 중 아직 주문되지 않은 건 (취소 주문은 미주문 간주)
const selectedGroups = ref<SelectedRfqGroup[]>([])
const selectedLoading = ref(false)

const fetchSelectedUnordered = async () => {
  selectedLoading.value = true
  try {
    const params = new URLSearchParams({ page: '1', size: '200', status: '견적완료', unorderedOnly: 'true' })
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/_searchGrouped?${params}`)
    const json = await res.json()
    selectedGroups.value = json.data ?? []
  } catch (e) {
    console.error('주문 대기(선정 완료) 조회 실패:', e)
  } finally {
    selectedLoading.value = false
  }
}

const resolveFileName = (file: string | null) => {
  if (!file) return ''
  const parts = file.split('/')
  return parts[parts.length - 1] ?? ''
}

const groupQty = (g: SelectedRfqGroup) => g.mqty || (g.ctQty != null ? String(g.ctQty) : '-')
const selectedPartnerOf = (g: SelectedRfqGroup) => g.partnerOrders.find(o => o.status === '견적완료')
const groupQuotePrice = (g: SelectedRfqGroup) => {
  const p = selectedPartnerOf(g)
  return p ? moneyWithSub(p.currency, p.priceOriginal, p.price, p.subCurrency, p.subPriceOriginal) : '-'
}

// 배송정보 — 레거시는 빈 값 대신 '0'이 저장돼 있어 '0'/빈값은 미입력으로 처리
const deliveryText = (o: G5ShopOrder) => {
  const company = o.odDeliveryCompany && o.odDeliveryCompany !== '0' ? o.odDeliveryCompany : ''
  const invoice = o.odInvoice && o.odInvoice !== '0' ? o.odInvoice : ''
  const text = [company, invoice].filter(Boolean).join(' ')
  return text || '미입력'
}

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const allSelectedOnPage = computed(() =>
  orders.value.length > 0 && orders.value.every(o => selectedOdIds.value.has(o.odId))
)

const toggleSelectAll = () => {
  if (allSelectedOnPage.value) {
    orders.value.forEach(o => selectedOdIds.value.delete(o.odId))
  } else {
    orders.value.forEach(o => selectedOdIds.value.add(o.odId))
  }
  selectedOdIds.value = new Set(selectedOdIds.value)
}

const toggleSelect = (odId: number) => {
  if (selectedOdIds.value.has(odId)) selectedOdIds.value.delete(odId)
  else selectedOdIds.value.add(odId)
  selectedOdIds.value = new Set(selectedOdIds.value)
}

const openDeleteSelected = () => {
  const targets = Array.from(selectedOdIds.value)
  if (targets.length === 0) return
  pendingDeleteTargets.value = targets
  pendingHasPaid.value = orders.value.some(
    o => selectedOdIds.value.has(o.odId) && (o.odReceiptPrice ?? 0) > 0,
  )
  confirmStage.value = 1
}

const confirmDialogTitle = computed(() => {
  if (confirmStage.value === 2) return '결제건 포함 — 최종 확인'
  const count = pendingDeleteTargets.value.length
  return `${count}개 PCB 주문 삭제`
})

const confirmDialogMessage = computed(() => {
  if (confirmStage.value === 2) {
    const paidCount = orders.value.filter(
      o => pendingDeleteTargets.value.includes(o.odId) && (o.odReceiptPrice ?? 0) > 0,
    ).length
    return `결제 완료 ${paidCount}건이 포함되어 있습니다.\n결제 데이터까지 함께 영구 삭제되며, 환불/정산은 별도 처리해야 합니다.\n되돌릴 수 없습니다.`
  }
  const count = pendingDeleteTargets.value.length
  return `선택한 ${count}개 주문과 연관된 장바구니/협력사 견적·발주·선적 데이터를 함께 삭제합니다.\n되돌릴 수 없습니다. 계속하시겠습니까?`
})

const confirmDialogConfirmLabel = computed(() =>
  confirmStage.value === 2 ? '강제 삭제' : '삭제',
)

const onConfirmDialogClose = () => {
  if (deleting.value) return
  confirmStage.value = 0
  pendingDeleteTargets.value = []
  pendingHasPaid.value = false
}

const onConfirmDialogConfirm = async () => {
  if (confirmStage.value === 1 && pendingHasPaid.value) {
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
      targets.map(odId =>
        authFetch(`${searchServerUrl}/api/g5ShopOrders/${odId}`, { method: 'DELETE' })
          .then(async res => {
            const json = await res.json().catch(() => ({ result: false, message: 'invalid response' }))
            if (!json.result) throw new Error(json.message || '삭제 실패')
            return odId
          })
      )
    )

    const succeeded = results.filter(r => r.status === 'fulfilled').length
    const failed = results.length - succeeded
    if (failed === 0) {
      showToast(`${succeeded}개 주문을 삭제했습니다.`, 'success')
    } else if (succeeded === 0) {
      const reason = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined
      showToast(`삭제 실패: ${reason?.reason?.message || '알 수 없는 오류'}`, 'error')
    } else {
      showToast(`성공 ${succeeded}건 / 실패 ${failed}건`, 'error')
    }
    await fetchOrders()
  } catch (e) {
    console.error('Failed to delete pcb orders:', e)
    showToast('삭제 처리 중 오류가 발생했습니다.', 'error')
  } finally {
    deleting.value = false
    confirmStage.value = 0
    pendingDeleteTargets.value = []
    pendingHasPaid.value = false
  }
}

const statusOptions = [
  { value: '', label: '전체' },
  { value: '주문', label: '주문' },
  { value: '입금', label: '입금' },
  { value: '준비', label: '준비' },
  { value: '배송', label: '배송' },
  { value: '완료', label: '완료' },
  { value: '취소', label: '취소' },
]

const fetchOrders = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value - 1),
      size: String(pageSize.value),
      caId: '10', // PCB
    })
    if (searchQuery.value) {
      params.set('q', searchQuery.value)
    }
    if (searchStatus.value) {
      params.set('odStatus', searchStatus.value)
    }
    const res = await authFetch(`${searchServerUrl}/api/g5ShopOrders/_search?${params}`)
    const json: OrderSearchResponse = await res.json()
    orders.value = json.data ?? []
    totalCount.value = json.totalCount ?? 0
    selectedOdIds.value = new Set()
  } catch (e) {
    console.error('PCB 발주 목록 조회 실패:', e)
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  currentPage.value = 1
  fetchOrders()
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchOrders()
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD HH:mm')
}

const formatPrice = (price: number) => {
  if (price == null) return '0'
  return price.toLocaleString('ko-KR')
}

onMounted(() => {
  fetchOrders()
  fetchSelectedUnordered()
})
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">PCB 주문 현황</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
          PCB
        </span>
      </div>
      <div class="flex items-center gap-3">
        <button
          v-if="selectedOdIds.size > 0"
          @click="openDeleteSelected"
          :disabled="deleting"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors
            border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed
            dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
          </svg>
          {{ deleting ? '삭제 중...' : `선택 삭제 (${selectedOdIds.size})` }}
        </button>
        <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
      </div>
    </div>

    <!-- 주문 대기 (선정 완료, 미주문) -->
    <section v-if="selectedLoading || selectedGroups.length > 0" class="mb-6">
      <div class="flex items-center gap-2 rounded-t-lg bg-indigo-600 px-4 py-2 text-white">
        <h2 class="text-sm font-semibold">⚡ 주문 대기 · 선정 완료</h2>
        <span class="ml-auto inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">{{ selectedGroups.length }}</span>
      </div>
      <div class="overflow-x-auto rounded-b-lg border border-t-0 border-indigo-200 dark:border-indigo-500/40">
        <table class="w-full text-sm text-left">
          <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
            <tr>
              <th class="px-4 py-3 font-medium w-32">견적번호</th>
              <th class="px-4 py-3 font-medium">파일</th>
              <th class="px-4 py-3 font-medium text-center w-20">수량</th>
              <th class="px-4 py-3 font-medium w-40">선정 협력사</th>
              <th class="px-4 py-3 font-medium text-right w-32">견적가</th>
              <th class="px-4 py-3 font-medium w-28">접수일</th>
              <th class="px-4 py-3 font-medium w-24">발주</th>
              <th class="px-4 py-3 font-medium w-40">PCB 검토</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr v-if="selectedLoading">
              <td colspan="8" class="px-4 py-8 text-center text-gray-400">불러오는 중...</td>
            </tr>
            <tr
              v-else
              v-for="g in selectedGroups"
              :key="g.itId"
              class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            >
              <td class="px-4 py-2.5">
                <button @click="router.push({ name: 'PcbReviewDetail', params: { itId: g.itId } })" class="cursor-pointer font-medium text-indigo-600 hover:underline dark:text-indigo-400">Q{{ g.itId }}</button>
              </td>
              <td class="px-4 py-2.5">
                <span v-if="resolveFileName(g.file)" class="text-gray-700 dark:text-gray-300" style="word-break: break-all">{{ resolveFileName(g.file) }}</span>
                <span v-else class="text-gray-400">-</span>
              </td>
              <td class="px-4 py-2.5 text-center text-gray-700 dark:text-gray-300">{{ groupQty(g) }}</td>
              <td class="px-4 py-2.5 text-gray-900 dark:text-white">
                {{ selectedPartnerOf(g)?.partnerCompanyName || selectedPartnerOf(g)?.partnerName || '-' }}
              </td>
              <td class="px-4 py-2.5 text-right tabular-nums text-gray-900 dark:text-white">{{ groupQuotePrice(g) }}</td>
              <td class="px-4 py-2.5 text-gray-500 dark:text-gray-400">{{ formatDate(g.latestWriteDate ?? '') }}</td>
              <td class="px-4 py-2.5">
                <span v-if="g.purchaseStatus" class="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(g.purchaseStatus)">{{ g.purchaseStatus }}</span>
                <span v-else class="inline-block whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-gray-700 dark:text-gray-400">미발주</span>
              </td>
              <td class="px-4 py-2.5">
                <div class="flex gap-1">
                  <button @click="router.push({ name: 'PcbReviewDetail', params: { itId: g.itId } })" class="cursor-pointer whitespace-nowrap rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700">상세보기</button>
                  <button @click="openEstimateModal(g.itId)" class="cursor-pointer whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20">견적서</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 검색 -->
    <div class="flex items-center gap-3 mb-4">
      <select
        v-model="searchStatus"
        @change="handleSearch"
        class="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
      >
        <option v-for="opt in statusOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
      </select>
      <div class="relative flex-1 max-w-md">
        <input
          v-model="searchQuery"
          @keyup.enter="handleSearch"
          type="text"
          placeholder="주문자명, 회원 ID 검색"
          class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 pl-9 text-sm text-gray-700 placeholder-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:placeholder-gray-500"
        />
        <font-awesome-icon icon="magnifying-glass" class="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
      </div>
      <button
        @click="handleSearch"
        class="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
      >
        검색
      </button>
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
                :disabled="orders.length === 0"
                @change="toggleSelectAll"
                class="cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </th>
            <th class="px-4 py-3 font-medium">주문번호</th>
            <th class="px-4 py-3 font-medium">주문자 정보</th>
            <th class="px-4 py-3 font-medium">상태</th>
            <th class="px-4 py-3 font-medium">결제방법</th>
            <th class="px-4 py-3 font-medium">결제·배송</th>
            <th class="px-4 py-3 font-medium">주문일시</th>
            <th class="px-4 py-3 font-medium w-24">발주</th>
            <th class="px-4 py-3 font-medium">PCB 검토</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading">
            <td colspan="9" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td colspan="9" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="order in orders"
            :key="order.odId"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            :class="{ 'bg-indigo-50/40 dark:bg-indigo-500/10': selectedOdIds.has(order.odId) }"
          >
            <td class="px-4 py-3">
              <input
                type="checkbox"
                :checked="selectedOdIds.has(order.odId)"
                @change="toggleSelect(order.odId)"
                class="cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </td>
            <td class="px-4 py-3 font-medium text-gray-900 dark:text-white">
              {{ order.odId }}
            </td>
            <td class="px-4 py-3">
              <div class="leading-snug">
                <p class="font-medium text-gray-900 dark:text-white">{{ order.odName || order.memberName || '-' }}</p>
                <p class="text-gray-500 dark:text-gray-500">{{ order.odHp || order.memberHp || '-' }}</p>
                <p class="text-gray-500 dark:text-gray-500">{{ order.odEmail || order.memberEmail || '-' }}</p>
              </div>
            </td>
            <td class="px-4 py-3">
              <span
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                :class="statusStyle(order.odStatus)"
              >
                {{ order.odStatus || '-' }}
              </span>
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              {{ order.odSettleCase || '-' }}
            </td>
            <td class="px-4 py-3">
              <div class="space-y-0.5 leading-snug whitespace-nowrap">
                <p><span class="text-gray-400">주문</span> <span class="font-medium text-gray-900 dark:text-white">{{ formatPrice(order.odCartPrice) }}원</span></p>
                <p>
                  <span class="text-gray-400">입금</span>
                  <span :class="order.odReceiptPrice > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400'">{{ formatPrice(order.odReceiptPrice) }}원</span>
                </p>
                <p><span class="text-gray-400">배송비</span> <span class="text-gray-700 dark:text-gray-300">{{ formatPrice(order.odSendCost) }}원</span></p>
                <p><span class="text-gray-400">배송</span> <span class="text-gray-700 dark:text-gray-300">{{ deliveryText(order) }}</span></p>
              </div>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap">
              {{ formatDate(order.odTime) }}
            </td>
            <td class="px-4 py-3">
              <span v-if="order.purchaseStatus" class="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(order.purchaseStatus)">{{ order.purchaseStatus }}</span>
              <span v-else class="inline-block whitespace-nowrap rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-gray-700 dark:text-gray-400">미발주</span>
            </td>
            <td class="px-4 py-3">
              <div v-if="order.itId" class="flex gap-1">
                <button
                  @click="router.push({ name: 'PcbReviewDetail', params: { itId: order.itId } })"
                  class="cursor-pointer whitespace-nowrap rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                >
                  상세보기
                </button>
                <button
                  @click="openEstimateModal(order.itId)"
                  class="cursor-pointer whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
                >
                  견적서
                </button>
              </div>
              <span v-else class="text-gray-400">-</span>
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
