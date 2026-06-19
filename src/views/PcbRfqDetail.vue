<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { uploadBomFile, getBomFileDownloadUrl, type BomUploadFileInfo } from '../services/uploadService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import { statusStyle } from '../utils/statusStyle'
import type { PcbCartDetail } from '../types/pcbCart'
import { SPEC_ROWS, rowValue, isRowVisible, resolveFileName } from '../types/pcbCart'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const { showToast } = useToast()

const orderId = route.params.id as string

interface PcbPartnerOrderInfo {
  id: number
  itId: string
  partnerMbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  status: string
  isSelectPartner: number
  price: number | null
  currency?: string
  priceOriginal?: number | null
  memo: string | null
  writeDate: string
  modifyDate: string | null
}

interface QuoteFile {
  id: number
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType: string | null
}

const loading = ref(false)
const error = ref<string | null>(null)
const order = ref<PcbPartnerOrderInfo | null>(null)
const cart = ref<PcbCartDetail | null>(null)

const priceInput = ref('')
const memoInput = ref('')
const submitting = ref(false)
const quoteFiles = ref<QuoteFile[]>([])
const selectedFile = ref<File | null>(null)

// 레거시 규칙: '협력사 견적요청'~'협력사 견적완료' 상태에서만 견적 입력/수정 가능
const editable = computed(() =>
  !!order.value && ['협력사 견적요청', '협력사 견적완료'].includes(order.value.status)
)

// 협력사 거래 통화 (USD 면 달러·소수점 입력, 그 외 원·정수)
const isUsd = computed(() => order.value?.currency === 'USD')
const moneyUnit = computed(() => (isUsd.value ? '$' : '원'))
const formatMoney = (num: number) => (isUsd.value
  ? num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : num.toLocaleString('ko-KR'))

const fetchDetail = async () => {
  loading.value = true
  error.value = null
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/${orderId}/detail`)
    const json: {
      result: boolean
      message?: string
      data?: { order: PcbPartnerOrderInfo; cart: PcbCartDetail | null; files?: QuoteFile[] }
    } = await res.json()
    if (!json.result || !json.data) {
      error.value = json.message || '데이터를 찾을 수 없습니다.'
      return
    }
    order.value = json.data.order
    cart.value = json.data.cart
    quoteFiles.value = json.data.files ?? []
    selectedFile.value = null
    const initPrice = json.data.order.priceOriginal != null ? json.data.order.priceOriginal : json.data.order.price
    priceInput.value = initPrice != null
      ? (json.data.order.currency === 'USD'
          ? initPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          : initPrice.toLocaleString('ko-KR'))
      : ''
    memoInput.value = json.data.order.memo ?? ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

onMounted(fetchDetail)

const formatPriceInput = () => {
  if (isUsd.value) {
    const num = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    priceInput.value = num > 0 ? formatMoney(num) : ''
  } else {
    const num = Number(priceInput.value.replace(/[^0-9]/g, ''))
    priceInput.value = num > 0 ? num.toLocaleString('ko-KR') : ''
  }
}

const onFileChange = (e: Event) => {
  const input = e.target as HTMLInputElement
  selectedFile.value = input.files?.[0] ?? null
}

const quoteFileDownloadUrl = (pathToken: string) => getBomFileDownloadUrl(pathToken)

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const submitButtonLabel = computed(() => {
  const editing = order.value?.status === '협력사 견적완료'
  if (selectedFile.value) return editing ? '견적·첨부 수정' : '견적·첨부 제출'
  return editing ? '견적 수정' : '견적 제출'
})

// 미저장 첨부 이탈 방지 — 파일만 고르고 제출 없이 떠나면 첨부가 누락되므로 경고
onBeforeRouteLeave(() => {
  if (selectedFile.value) {
    return window.confirm('선택한 견적서 첨부가 아직 저장되지 않았습니다.\n페이지를 떠나면 첨부가 사라집니다. 나가시겠습니까?')
  }
  return true
})

const beforeUnloadHandler = (e: BeforeUnloadEvent) => {
  if (!selectedFile.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', beforeUnloadHandler))
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnloadHandler))

const submitQuote = async () => {
  const price = isUsd.value
    ? parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    : Number(priceInput.value.replace(/[^0-9]/g, ''))
  if (!price || price <= 0) {
    showToast('견적가를 입력해주세요.', 'error')
    return
  }
  if (submitting.value) return
  submitting.value = true
  try {
    let files: BomUploadFileInfo[] | undefined
    if (selectedFile.value) {
      const uploadRes = await uploadBomFile(selectedFile.value)
      if (!uploadRes.result || !uploadRes.data?.length) {
        showToast('첨부파일 업로드에 실패했습니다.', 'error')
        return
      }
      files = uploadRes.data
    }
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/${orderId}/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ price, memo: memoInput.value, ...(files ? { files } : {}) }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '견적 제출에 실패했습니다.', 'error')
      return
    }
    showToast('견적이 제출되었습니다.', 'success')
    await fetchDetail()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '견적 제출에 실패했습니다.', 'error')
  } finally {
    submitting.value = false
  }
}

const writeDate = computed(() =>
  order.value?.writeDate ? moment(order.value.writeDate).format('YYYY-MM-DD HH:mm') : ''
)
const modifyDate = computed(() =>
  order.value?.modifyDate ? moment(order.value.modifyDate).format('YYYY-MM-DD HH:mm') : ''
)

const fileName = computed(() => resolveFileName(cart.value?.file))
const fileUrl = computed(() => (cart.value?.file ? `${samplepcbUrl}${cart.value.file}` : ''))

const qtyDisplay = computed(() => {
  const c = cart.value
  if (!c) return ''
  if (c.mqty) return `${c.mqty} / ${c.qty || ''}`
  return c.qty || ''
})

const visibleSpecRows = computed(() => {
  const c = cart.value
  if (!c) return []
  return SPEC_ROWS.filter(r => !r.colspan && isRowVisible(r, c))
})

const requestRow = computed(() => {
  const c = cart.value
  if (!c) return null
  const row = SPEC_ROWS.find(r => r.colspan && isRowVisible(r, c))
  if (!row) return null
  return { label: row.label, value: rowValue(row, c) }
})
</script>

<template>
  <div class="p-6">
    <div style="max-width: 1200px">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">PCB RFQ 상세</h1>
      <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
        PCB
      </span>
      <span v-if="order" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
        견적번호 Q{{ order.itId }}
      </span>
      <span v-if="order" class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(order.status)">
        {{ order.status }}
      </span>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>
    <div v-else-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
      {{ error }}
    </div>

    <template v-else-if="order">
      <!-- 메타 카드 -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <div class="grid gap-4" style="grid-template-columns: repeat(4, 1fr)">
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">접수일</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ writeDate || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">아이템</div>
            <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ cart?.itName || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">수량</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ qtyDisplay || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">PCB 파일</div>
            <div class="mt-1 text-sm" style="word-break: break-all">
              <a
                v-if="fileUrl"
                :href="fileUrl"
                class="text-indigo-600 hover:underline dark:text-indigo-400"
                target="_blank"
                rel="noopener"
              >{{ fileName }}</a>
              <span v-else class="text-gray-900 dark:text-white">-</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 견적 입력 카드 -->
      <div class="mb-4 rounded-lg border border-cyan-200 bg-cyan-50/40 p-4 dark:border-cyan-500/30 dark:bg-cyan-500/[0.06]">
        <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">견적 입력</h2>
        <div class="flex flex-wrap items-end gap-3">
          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              견적가({{ moneyUnit }})
              <span v-if="isUsd" class="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">USD</span>
            </label>
            <input
              v-model="priceInput"
              @blur="formatPriceInput"
              :disabled="!editable"
              type="text"
              :inputmode="isUsd ? 'decimal' : 'numeric'"
              :placeholder="isUsd ? '0.00' : '0'"
              class="w-44 rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 disabled:bg-gray-100 disabled:text-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:disabled:bg-gray-700"
            />
          </div>
          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">견적서 첨부 (선택)</label>
            <div v-if="editable" class="flex items-center gap-2">
              <label
                class="cursor-pointer whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-white/10"
                :class="submitting ? 'pointer-events-none opacity-40' : ''"
              >
                파일 선택
                <input type="file" class="hidden" :disabled="submitting" @change="onFileChange" />
              </label>
              <span
                v-if="selectedFile"
                class="max-w-[180px] truncate text-xs text-gray-600 dark:text-gray-300"
                :title="selectedFile.name"
              >{{ selectedFile.name }}</span>
            </div>
            <div v-else class="px-1 py-2 text-sm text-gray-400">-</div>
          </div>
          <button
            v-if="editable"
            @click="submitQuote"
            :disabled="submitting"
            class="cursor-pointer rounded-lg px-5 py-2 text-sm font-medium text-white transition-colors disabled:opacity-50"
            :class="selectedFile
              ? 'bg-amber-500 hover:bg-amber-600 dark:bg-amber-500 dark:hover:bg-amber-400'
              : 'bg-cyan-600 hover:bg-cyan-700 dark:bg-cyan-600 dark:hover:bg-cyan-500'"
          >
            {{ submitButtonLabel }}
          </button>
        </div>

        <!-- 메모 (전체 너비, 아래로 분리) -->
        <div class="mt-3">
          <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">메모 (납기/조건 등, 선택)</label>
          <input
            v-model="memoInput"
            :disabled="!editable"
            type="text"
            placeholder="예: 납기 7일, 택배 포함"
            class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 disabled:bg-gray-100 disabled:text-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:disabled:bg-gray-700"
          />
        </div>

        <!-- 미저장 첨부 경고 — 파일 선택만으로 저장됐다고 착각하지 않도록 -->
        <div
          v-if="selectedFile"
          class="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
        >
          <svg class="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.8">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m0 3.75h.008M10.36 3.591l-7.4 12.815A1.5 1.5 0 0 0 4.26 18.75h15.48a1.5 1.5 0 0 0 1.3-2.344l-7.4-12.815a1.5 1.5 0 0 0-2.58 0z" />
          </svg>
          <span>
            <b>{{ selectedFile.name }}</b> ({{ formatSize(selectedFile.size) }}) — 아직 저장되지 않았습니다.
            ‘{{ submitButtonLabel }}’ 버튼을 눌러야 업로드됩니다.
          </span>
        </div>

        <!-- 첨부된 견적서 목록 -->
        <div class="mt-3">
          <span class="text-xs font-medium text-gray-600 dark:text-gray-300">첨부된 견적서</span>
          <ul v-if="quoteFiles.length" class="mt-1 space-y-1">
            <li v-for="f in quoteFiles" :key="f.id" class="flex items-center gap-2 text-xs">
              <a
                :href="quoteFileDownloadUrl(f.pathToken)"
                class="text-indigo-600 hover:underline dark:text-indigo-400"
                target="_blank"
                rel="noopener"
              >{{ f.originFileName }}</a>
              <span class="text-gray-400">({{ formatSize(f.size) }})</span>
            </li>
          </ul>
          <p v-else class="mt-1 text-xs text-gray-400">첨부된 견적서가 없습니다.</p>
          <p v-if="editable && quoteFiles.length" class="mt-1 text-[11px] text-gray-400">
            새 파일을 선택하면 기존 첨부를 대체합니다. 선택하지 않으면 유지됩니다.
          </p>
        </div>

        <p v-if="!editable" class="mt-2 text-xs text-amber-600 dark:text-amber-400">
          현재 상태({{ order.status }})에서는 견적을 수정할 수 없습니다.
        </p>
        <p v-else-if="order.status === '협력사 견적완료'" class="mt-2 text-xs text-gray-500 dark:text-gray-400">
          {{ modifyDate }} 견적 제출됨 — 수정 후 다시 제출할 수 있습니다.
        </p>
      </div>

      <!-- PCB 스펙 -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <h2 class="border-b border-gray-200 px-4 py-3 text-sm font-bold text-gray-900 dark:border-gray-700 dark:text-white">
          PCB 제작사양
        </h2>
        <div class="grid gap-x-6 gap-y-2 p-4 text-sm" style="grid-template-columns: 1fr 1fr">
          <div v-if="visibleSpecRows.length === 0" style="grid-column: span 2" class="text-center text-gray-400 py-6">
            표시할 스펙이 없습니다.
          </div>
          <div
            v-for="row in visibleSpecRows"
            :key="row.label"
            class="flex gap-3 border-b border-gray-100 pb-2 dark:border-gray-800"
          >
            <dt class="shrink-0 w-28 text-gray-500 dark:text-gray-400">{{ row.label }}</dt>
            <dd class="flex-1 text-gray-900 dark:text-gray-100" style="white-space: pre-wrap; word-break: break-word">{{ rowValue(row, cart!) }}</dd>
          </div>
        </div>
      </div>

      <!-- 요청사항 -->
      <div v-if="requestRow" class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <h2 class="mb-2 text-sm font-bold text-gray-900 dark:text-white">{{ requestRow.label }}</h2>
        <p class="text-sm text-gray-700 dark:text-gray-300" style="white-space: pre-wrap; word-break: break-word">{{ requestRow.value }}</p>
      </div>
    </template>

    </div>

    <ToastMessage />
  </div>
</template>
