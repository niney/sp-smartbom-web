<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import EstimatePrintModal from '../components/estimate/EstimatePrintModal.vue'
import EstimateMailModal from '../components/estimate/EstimateMailModal.vue'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import { statusStyle } from '../utils/statusStyle'
import { useToast } from '../composables/useToast'

const router = useRouter()

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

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
  odReceiptPrice: number | null
}

type PaymentState = 'none' | 'unpaid' | 'paid'

const getPaymentState = (price: number | null | undefined): PaymentState => {
  if (price == null) return 'none'
  if (price > 0) return 'paid'
  return 'unpaid'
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
const selectedItIds = ref<Set<string>>(new Set())
const deleting = ref(false)

const confirmStage = ref<0 | 1 | 2>(0)
const pendingDeleteTargets = ref<string[]>([])
const pendingHasPaid = ref(false)

const { showToast } = useToast()

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const allSelectedOnPage = computed(() =>
  estimates.value.length > 0 && estimates.value.every(e => selectedItIds.value.has(e.itId))
)

const toggleSelectAll = () => {
  if (allSelectedOnPage.value) {
    estimates.value.forEach(e => selectedItIds.value.delete(e.itId))
  } else {
    estimates.value.forEach(e => selectedItIds.value.add(e.itId))
  }
  selectedItIds.value = new Set(selectedItIds.value)
}

const toggleSelect = (itId: string) => {
  if (selectedItIds.value.has(itId)) selectedItIds.value.delete(itId)
  else selectedItIds.value.add(itId)
  selectedItIds.value = new Set(selectedItIds.value)
}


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
    selectedItIds.value = new Set()
  } catch (e) {
    console.error('Failed to fetch estimates:', e)
  } finally {
    loading.value = false
  }
}

const openDeleteSelected = () => {
  const targets = Array.from(selectedItIds.value)
  if (targets.length === 0) return
  pendingDeleteTargets.value = targets
  pendingHasPaid.value = estimates.value.some(
    e => selectedItIds.value.has(e.itId) && getPaymentState(e.odReceiptPrice) === 'paid',
  )
  confirmStage.value = 1
}

const confirmDialogTitle = computed(() => {
  if (confirmStage.value === 2) return '결제건 포함 — 최종 확인'
  const count = pendingDeleteTargets.value.length
  return `${count}개 견적 삭제`
})

const confirmDialogMessage = computed(() => {
  if (confirmStage.value === 2) {
    const paidCount = estimates.value.filter(
      e => pendingDeleteTargets.value.includes(e.itId) && getPaymentState(e.odReceiptPrice) === 'paid',
    ).length
    return `결제 완료 ${paidCount}건이 포함되어 있습니다.\n결제 데이터까지 함께 영구 삭제되며, 환불/정산은 별도 처리해야 합니다.\n되돌릴 수 없습니다.`
  }
  const count = pendingDeleteTargets.value.length
  return `선택한 ${count}개 견적과 연관된 장바구니/주문/견적 데이터를 함께 삭제합니다.\n되돌릴 수 없습니다. 계속하시겠습니까?`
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
      targets.map(itId =>
        authFetch(`${searchServerUrl}/api/spItems/${encodeURIComponent(itId)}`, { method: 'DELETE' })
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
      showToast(`${succeeded}개 견적을 삭제했습니다.`, 'success')
    } else if (succeeded === 0) {
      const reason = results.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined
      showToast(`삭제 실패: ${reason?.reason?.message || '알 수 없는 오류'}`, 'error')
    } else {
      showToast(`성공 ${succeeded}건 / 실패 ${failed}건`, 'error')
    }
    await fetchEstimates()
  } catch (e) {
    console.error('Failed to delete estimates:', e)
    showToast('삭제 처리 중 오류가 발생했습니다.', 'error')
  } finally {
    deleting.value = false
    confirmStage.value = 0
    pendingDeleteTargets.value = []
    pendingHasPaid.value = false
  }
}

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

const estimateV2Open = ref(false)
const estimateV2ItId = ref('')

const openEstimateV2 = (itId: string) => {
  estimateV2ItId.value = itId
  estimateV2Open.value = true
}

const mailModalOpen = ref(false)
const mailModalItId = ref('')
const mailModalEmail = ref('')
const mailModalName = ref('')

const openMailModal = (est: Estimate) => {
  mailModalItId.value = est.itId
  mailModalEmail.value = est.mbEmail || ''
  mailModalName.value = est.mbName || ''
  mailModalOpen.value = true
}

onMounted(() => {
  fetchEstimates()
})
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">BOM 검토</h1>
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
                :disabled="estimates.length === 0"
                @change="toggleSelectAll"
                class="cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </th>
            <th class="px-4 py-3 font-medium w-24">견적번호</th>
            <th class="px-4 py-3 font-medium w-70">고객 정보</th>
            <th class="px-4 py-3 font-medium">견적명</th>
            <th class="px-4 py-3 font-medium text-center">항목수</th>
            <th class="px-4 py-3 font-medium text-right">금액</th>
            <th class="px-4 py-3 font-medium">상태</th>
            <th class="px-4 py-3 font-medium">결제</th>
            <th class="px-4 py-3 font-medium">견적일</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="!loading && estimates.length === 0">
            <td colspan="9" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="est in estimates"
            :key="est.id"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            :class="{ 'bg-indigo-50/40 dark:bg-indigo-500/10': selectedItIds.has(est.itId) }"
          >
            <td class="px-4 py-3">
              <input
                type="checkbox"
                :checked="selectedItIds.has(est.itId)"
                @change="toggleSelect(est.itId)"
                class="cursor-pointer rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
            </td>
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
                <button
                  @click="openEstimateV2(est.itId)"
                  class="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
                >
                  견적서(v2)
                </button>
                <button
                  @click="openMailModal(est)"
                  class="cursor-pointer rounded-lg border border-green-200 bg-green-50 px-3 py-1 text-xs font-medium text-green-600 hover:bg-green-100 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-400 dark:hover:bg-green-500/20"
                >
                  메일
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
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(est.status)">
                {{ est.status?.toUpperCase() }}
              </span>
            </td>
            <td class="px-4 py-3">
              <span
                v-if="getPaymentState(est.odReceiptPrice) === 'paid'"
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                :title="`입금 ${formatPrice(est.odReceiptPrice || 0)}원`"
              >입금</span>
              <span
                v-else-if="getPaymentState(est.odReceiptPrice) === 'unpaid'"
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
              >주문</span>
              <span
                v-else
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
              >견적</span>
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

    <EstimatePrintModal
      :is-open="estimateV2Open"
      :it-id="estimateV2ItId"
      @close="estimateV2Open = false"
    />

    <EstimateMailModal
      :is-open="mailModalOpen"
      :it-id="mailModalItId"
      :email="mailModalEmail"
      :name="mailModalName"
      @close="mailModalOpen = false"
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
