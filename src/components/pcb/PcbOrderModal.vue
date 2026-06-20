<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import SelectBox from '../ui/SelectBox.vue'
import type { SelectOption } from '../ui/SelectBox.vue'
import { authFetch } from '../../services/fetchService'
import { formatUsd, formatCny } from '../../utils/currency'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

export interface PcbOrderInitial {
  orderPrice: number | null
  orderPriceOriginal?: number | null // USD 발주 수정 시 원본 달러 금액
  exchangeRate?: number | null       // USD 발주 수정 시 박제 환율
  orderSubCurrency?: string | null   // 부화폐(위안화)로 입력했던 발주 — 'CNY'
  orderSubPriceOriginal?: number | null // 위안화 원본 발주가
  paymentTerms: string | null
  remitted: boolean
  deliveryDate: string | null // YYYY-MM-DD
  memo: string | null
}

export interface PcbOrderSubmit {
  orderPrice: number          // 주화폐 정본 원본 금액 (USD/KRW). 위안화 입력이어도 환산된 정본
  exchangeRate?: number       // USD 발주 시 적용 환율(USD→KRW)
  subCurrency?: string        // 부화폐로 입력했으면 'CNY'
  subPriceOriginal?: number   // 위안화 원본 금액
  subExchangeRate?: number    // 입력 시점 CNY→USD 환율
  paymentTerms: string
  remitted: boolean
  deliveryDate: string // '' = 미지정
  memo: string
  file: File | null
}

const props = defineProps<{
  isOpen: boolean
  title?: string
  partnerLabel: string
  quotePrice?: number | null // 협력사 견적가 (참고 표시 + 발주가 기본값. USD 면 달러 원본)
  initial?: PcbOrderInitial | null // 기존 발주서 수정 시 프리필
  submitting?: boolean
  currency?: string // 발주 대상 통화 'KRW'(기본) | 'USD'
  subCurrency?: string // 발주 대상 부화폐 설정값 'CNY' (있으면 위안화 입력 토글 노출)
}>()

const isUsd = computed(() => props.currency === 'USD')

// 부화폐(위안화) — USD 발주 대상이 부화폐 CNY 설정 시 위안화로도 입력 가능. 정본은 그래도 달러.
const hasSubCurrency = computed(() => isUsd.value && props.subCurrency === 'CNY')
const inputCurrency = ref<'USD' | 'CNY'>('USD')
const inputIsCny = computed(() => hasSubCurrency.value && inputCurrency.value === 'CNY')
const cnyToUsdRate = ref<number | null>(null)
const moneyUnit = computed(() => (inputIsCny.value ? '¥' : isUsd.value ? '$' : '원'))

// 위안화 입력 시 달러(정본) 환산값. USD 직접 입력이면 그대로.
const orderUsd = computed(() => {
  if (!isUsd.value) return null
  if (inputIsCny.value) {
    if (cnyToUsdRate.value == null) return null
    const cny = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    return cny ? cny * cnyToUsdRate.value : null
  }
  const amt = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
  return amt || null
})

const fetchCnyRate = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/cny`)
    const json: { result: boolean; data?: number } = await res.json()
    if (json.result && json.data != null) cnyToUsdRate.value = Number(json.data)
  } catch { /* prefill 실패 무시 */ }
}

const setInputCurrency = (c: 'USD' | 'CNY') => {
  if (inputCurrency.value === c) return
  inputCurrency.value = c
  priceInput.value = ''
}

const emit = defineEmits<{
  close: []
  submit: [payload: PcbOrderSubmit]
}>()

const PAYMENT_TERMS_OPTIONS: SelectOption[] = [
  { value: 'T/T in Advance', label: 'T/T in Advance' },
  { value: 'NET30 DAYS', label: 'NET30 DAYS' },
  { value: '50% PRE-PAID', label: '50% PRE-PAID' },
]

const priceInput = ref('')
const exchangeRateInput = ref('')
const paymentTerms = ref('')
const remitted = ref(false)
const deliveryDate = ref('')
const memoInput = ref('')
const file = ref<File | null>(null)
const errorMsg = ref('')

const convertedKrw = computed(() => {
  if (!isUsd.value) return null
  const usd = orderUsd.value
  const rate = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
  if (!usd || !rate) return null
  return Math.round(usd * rate)
})
const formatRateInput = () => {
  const num = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
  exchangeRateInput.value = num > 0 ? num.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''
}
const fetchExchangeRate = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/usd`)
    const json: { result: boolean; data?: number } = await res.json()
    if (json.result && json.data != null) {
      exchangeRateInput.value = Number(json.data).toLocaleString('en-US', { maximumFractionDigits: 2 })
    }
  } catch { /* prefill 실패 무시 — 수동 입력 */ }
}

watch(() => props.isOpen, (open) => {
  if (!open) return
  const init = props.initial
  paymentTerms.value = init?.paymentTerms ?? ''
  remitted.value = init?.remitted ?? false
  deliveryDate.value = init?.deliveryDate ?? ''
  memoInput.value = init?.memo ?? ''
  file.value = null
  errorMsg.value = ''
  cnyToUsdRate.value = null
  inputCurrency.value = 'USD'
  if (hasSubCurrency.value) fetchCnyRate()
  if (isUsd.value) {
    if (init?.orderSubCurrency === 'CNY' && init?.orderSubPriceOriginal != null) {
      // 위안화로 입력했던 발주 수정 — 위안화 입력 모드로 prefill
      inputCurrency.value = 'CNY'
      priceInput.value = formatCny(init.orderSubPriceOriginal)
    } else {
      const base = init?.orderPriceOriginal ?? props.quotePrice ?? null
      priceInput.value = base != null ? formatUsd(base) : ''
    }
    if (init?.exchangeRate != null) {
      exchangeRateInput.value = Number(init.exchangeRate).toLocaleString('en-US', { maximumFractionDigits: 2 })
    } else {
      exchangeRateInput.value = ''
      fetchExchangeRate()
    }
  } else {
    const basePrice = init?.orderPrice ?? props.quotePrice ?? null
    priceInput.value = basePrice != null ? basePrice.toLocaleString('ko-KR') : ''
  }
})

const formatPriceInput = () => {
  if (inputIsCny.value) {
    const num = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    priceInput.value = num > 0 ? formatCny(num) : ''
  } else if (isUsd.value) {
    const num = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    priceInput.value = num > 0 ? formatUsd(num) : ''
  } else {
    const num = Number(priceInput.value.replace(/[^0-9]/g, ''))
    priceInput.value = num > 0 ? num.toLocaleString('ko-KR') : ''
  }
}

const onFileChange = (e: Event) => {
  const input = e.target as HTMLInputElement
  file.value = input.files?.[0] ?? null
}

const formatSize = (size: number): string => {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

const handleSubmit = () => {
  if (props.submitting) return
  // 발주가 정본(주화폐) 산출 — 위안화 입력이면 달러로 환산, 부화폐 원본·환율 동봉
  let orderPrice: number
  let subPayload: { subCurrency?: string; subPriceOriginal?: number; subExchangeRate?: number } = {}
  if (inputIsCny.value) {
    const cny = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    if (!cny || cny <= 0) {
      errorMsg.value = '발주가를 입력해주세요.'
      return
    }
    if (cnyToUsdRate.value == null || cnyToUsdRate.value <= 0) {
      errorMsg.value = '위안화 환율을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'
      return
    }
    orderPrice = Math.round(cny * cnyToUsdRate.value * 100) / 100 // 달러 소수점 2자리
    subPayload = { subCurrency: 'CNY', subPriceOriginal: cny, subExchangeRate: cnyToUsdRate.value }
  } else {
    orderPrice = isUsd.value
      ? parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
      : Number(priceInput.value.replace(/[^0-9]/g, ''))
    if (!orderPrice || orderPrice <= 0) {
      errorMsg.value = '발주가를 입력해주세요.'
      return
    }
  }
  let exchangeRate: number | undefined
  if (isUsd.value) {
    exchangeRate = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
    if (!exchangeRate || exchangeRate <= 0) {
      errorMsg.value = 'USD 발주에는 환율을 입력해야 합니다.'
      return
    }
  }
  errorMsg.value = ''
  emit('submit', {
    orderPrice,
    ...(exchangeRate ? { exchangeRate } : {}),
    ...subPayload,
    paymentTerms: paymentTerms.value,
    remitted: remitted.value,
    deliveryDate: deliveryDate.value,
    memo: memoInput.value,
    file: file.value,
  })
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="!submitting && emit('close')"
  >
    <div class="w-[480px] max-w-[90vw] rounded-xl bg-white p-5 shadow-2xl dark:bg-[#1a1d23]">
      <h3 class="text-base font-semibold text-gray-900 dark:text-white m-0">{{ title || 'PCB 발주' }}</h3>
      <p class="mt-1 mb-4 text-xs text-gray-500 dark:text-gray-400 m-0">
        발주서가 생성되면 PCB 발주 내역과 물류/선적에서 진행할 수 있습니다. 같은 협력사에 다시 발주하면 기존 발주서가 갱신됩니다.
      </p>

      <dl class="mb-4 space-y-1.5 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800">
        <div class="flex gap-3">
          <dt class="w-24 text-gray-500 dark:text-gray-400">발주 대상</dt>
          <dd class="font-medium text-gray-900 dark:text-white">{{ partnerLabel }}</dd>
        </div>
        <div v-if="quotePrice != null" class="flex gap-3">
          <dt class="w-24 text-gray-500 dark:text-gray-400">협력사 견적가</dt>
          <dd class="tabular-nums text-gray-900 dark:text-white">
            {{ isUsd
              ? '$' + quotePrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
              : quotePrice.toLocaleString('ko-KR') + '원' }}
          </dd>
        </div>
      </dl>

      <div class="space-y-3">
        <div>
          <label class="mb-1 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
            <span>발주가({{ moneyUnit }}) — 필수</span>
            <span v-if="isUsd" class="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">{{ inputIsCny ? 'CNY' : 'USD' }}</span>
            <!-- 부화폐(위안화) 발주 대상: 입력 통화 토글 -->
            <span v-if="hasSubCurrency" class="ml-1 inline-flex overflow-hidden rounded border border-gray-300 dark:border-gray-600">
              <button
                type="button"
                :disabled="submitting"
                class="px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="!inputIsCny ? 'bg-emerald-500 text-white' : 'bg-white text-gray-500 dark:bg-gray-800 dark:text-gray-300'"
                @click="setInputCurrency('USD')"
              >$ USD</button>
              <button
                type="button"
                :disabled="submitting"
                class="px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="inputIsCny ? 'bg-amber-500 text-white' : 'bg-white text-gray-500 dark:bg-gray-800 dark:text-gray-300'"
                @click="setInputCurrency('CNY')"
              >¥ CNY</button>
            </span>
          </label>
          <input
            v-model="priceInput"
            @blur="formatPriceInput"
            :disabled="submitting"
            type="text"
            :inputmode="(inputIsCny || isUsd) ? 'decimal' : 'numeric'"
            :placeholder="(inputIsCny || isUsd) ? '0.00' : '0'"
            class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
          <!-- 위안화 환산 미리보기. 부화폐 협력사는 USD/CNY 무관 항상 한 줄(h-4) 예약 — 통화 토글 시 아래 입력들이 안 밀리게 -->
          <p v-if="hasSubCurrency" class="mt-1 h-4 text-[11px] leading-4 text-gray-500 dark:text-gray-400">
            <template v-if="inputIsCny && cnyToUsdRate == null">환율 조회 중…</template>
            <template v-else-if="inputIsCny">
              정본 ≈ <span class="font-semibold text-gray-700 dark:text-gray-200">${{ formatUsd(orderUsd ?? 0) }}</span>
              <span class="text-gray-400"> (¥1 = ${{ cnyToUsdRate }})</span>
            </template>
          </p>
        </div>

        <div v-if="isUsd" class="flex items-end gap-3">
          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">적용 환율 (원/$) — 필수</label>
            <input
              v-model="exchangeRateInput"
              @blur="formatRateInput"
              :disabled="submitting"
              type="text"
              inputmode="decimal"
              placeholder="예: 1350"
              class="w-32 rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
          </div>
          <div class="pb-2 text-sm">
            <span class="text-gray-500 dark:text-gray-400">환산 발주가: </span>
            <span class="font-medium tabular-nums text-gray-900 dark:text-white">{{ convertedKrw != null ? convertedKrw.toLocaleString('ko-KR') + '원' : '-' }}</span>
          </div>
        </div>

        <div class="flex items-end gap-3">
          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">결제조건</label>
            <SelectBox
              :options="PAYMENT_TERMS_OPTIONS"
              :model-value="paymentTerms"
              placeholder="선택"
              show-empty-option
              empty-option-label="선택 안함"
              auto-width
              :disabled="submitting"
              @update:model-value="paymentTerms = $event"
            />
          </div>
          <label
            class="flex items-center gap-1.5 pb-2 text-xs cursor-pointer select-none"
            :class="submitting ? 'opacity-40 pointer-events-none' : ''"
          >
            <input
              v-model="remitted"
              type="checkbox"
              class="w-3.5 h-3.5 cursor-pointer accent-indigo-600"
              :disabled="submitting"
            />
            <span class="text-gray-700 dark:text-gray-200">송금 완료</span>
          </label>
          <div class="ml-auto">
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">납기일</label>
            <input
              v-model="deliveryDate"
              :disabled="submitting"
              type="date"
              class="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">메모 (선택)</label>
          <input
            v-model="memoInput"
            :disabled="submitting"
            type="text"
            placeholder="예: 작업 시 주의사항, 운송 조건"
            class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
        </div>

        <div class="flex items-center gap-2">
          <template v-if="file">
            <span class="text-xs text-gray-700 dark:text-gray-300 max-w-[220px] truncate" :title="file.name">{{ file.name }}</span>
            <span class="text-[11px] text-gray-500 dark:text-gray-400">{{ formatSize(file.size) }}</span>
            <button
              class="cursor-pointer rounded border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10"
              :disabled="submitting"
              @click="file = null"
            >
              제거
            </button>
          </template>
          <label
            v-else
            class="cursor-pointer rounded border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/10"
            :class="submitting ? 'opacity-40 pointer-events-none' : ''"
          >
            첨부파일 선택 (선택)
            <input type="file" class="hidden" :disabled="submitting" @change="onFileChange" />
          </label>
          <span v-if="initial && !file" class="text-[11px] text-gray-400">미선택 시 기존 첨부 유지</span>
        </div>
      </div>

      <p v-if="errorMsg" class="mt-3 text-xs text-red-500">{{ errorMsg }}</p>

      <div class="mt-4 flex justify-end gap-2">
        <button
          @click="emit('close')"
          :disabled="submitting"
          class="cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white disabled:opacity-40"
        >
          취소
        </button>
        <button
          @click="handleSubmit"
          :disabled="submitting"
          class="cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center gap-2"
        >
          <svg v-if="submitting" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          {{ submitting ? '발주 처리중...' : (initial ? '발주 수정' : '발주') }}
        </button>
      </div>
    </div>
  </div>
</template>
