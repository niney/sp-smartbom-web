<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import SelectBox from '../ui/SelectBox.vue'
import type { SelectOption } from '../ui/SelectBox.vue'
import { authFetch } from '../../services/fetchService'
import { formatByCurrency, moneyText, currencySymbol } from '../../utils/currency'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

export interface PcbOrderInitial {
  orderPrice: number | null
  orderPriceOriginal?: number | null // 외화 발주 수정 시 결제통화 원본 금액
  exchangeRate?: number | null       // 외화 발주 수정 시 박제 환율(결제통화→KRW)
  orderSubCurrency?: string | null   // 결제통화와 다른 입력통화로 입력했던 발주 — 입력통화 코드
  orderSubPriceOriginal?: number | null // 입력 원본 발주가
  paymentTerms: string | null
  remitted: boolean
  deliveryDate: string | null // YYYY-MM-DD
  memo: string | null
  destinationCountry?: string | null // 배송 목적지 국가 (기존 발주 수정 시 프리필)
}

export interface PcbOrderSubmit {
  orderPrice: number          // 결제 통화 정본 금액 (KRW/USD/CNY). 입력≠결제면 환산된 결제금액
  exchangeRate?: number       // 결제통화→KRW 환율 (KRW 회계 박제용, 관리자 직접발주 외화 건)
  subCurrency?: string        // 입력≠결제면 입력통화 코드
  subPriceOriginal?: number   // 입력 원본 금액
  subExchangeRate?: number    // 입력 시점 입력통화→결제통화 환율
  paymentTerms: string
  remitted: boolean
  deliveryDate: string // '' = 미지정
  memo: string
  destinationCountry?: string // 배송 목적지 국가 (KR/CN/VN). 발주 대상이 마스터딜러면 미포함.
  file: File | null
}

const props = withDefaults(defineProps<{
  isOpen: boolean
  title?: string
  partnerLabel: string
  quotePrice?: number | null // 협력사 견적가 (참고 표시 + 발주가 기본값. 결제통화 원본)
  initial?: PcbOrderInitial | null // 기존 발주서 수정 시 프리필
  submitting?: boolean
  settlementCurrency?: string // 발주 결제통화(링크) 'KRW'(기본) | 'USD' | 'CNY'
  inputCurrency?: string      // 발주 대상 입력통화 설정값 (결제통화와 다르면 입력 토글 노출)
  krwAccounting?: boolean     // 결제통화≠KRW일 때 KRW 환산(order_price) 박제 필요 — 관리자 직접발주 true, MD 재발주 false
  showDestination?: boolean   // 배송 목적지 선택 노출 — 발주 대상이 실제 협력사면 true, 마스터딜러면 false(물류 안 함)
  lockedDestination?: string  // 관리자가 상위(관리자→MD) 발주서에 지정한 목적지 — 있으면 MD는 못 바꿈(잠금, 강제 상속)
}>(), {
  // Vue 의 Boolean prop 은 미전달 시 false 가 되므로, 기본 true 를 명시해야 한다.
  krwAccounting: true,
  showDestination: true,
})

type Ccy = 'KRW' | 'USD' | 'CNY'
const normCcy = (c?: string | null): Ccy => (c === 'USD' || c === 'CNY') ? c : 'KRW'

const settleCcy = computed<Ccy>(() => normCcy(props.settlementCurrency))
const isNonKrw = computed(() => settleCcy.value !== 'KRW')
// 결제통화→KRW 회계 환율 입력 노출 — 외화이면서 KRW 회계가 필요할 때(관리자 직접발주)
const needsRate = computed(() => isNonKrw.value && props.krwAccounting !== false)

// 입력 통화(결제통화와 다르면 두 통화 입력 토글)
const partnerInputCcy = computed<Ccy | null>(() => {
  const c = props.inputCurrency
  return (c === 'USD' || c === 'CNY' || c === 'KRW') ? (c as Ccy) : null
})
const hasCcyToggle = computed(() => !!partnerInputCcy.value && partnerInputCcy.value !== settleCcy.value)
const inputCcy = ref<Ccy>('KRW')                  // watch 에서 결제통화로 초기화
const inputIsConverted = computed(() => inputCcy.value !== settleCcy.value) // 입력≠결제 → 환산
const convRate = ref<number | null>(null)          // 입력→결제 환율
const inputDecimal = computed(() => inputCcy.value !== 'KRW')
const moneyUnit = computed(() => currencySymbol(inputCcy.value).replace('₩', '원'))

// 결제 통화 정본 금액. 입력==결제면 그대로, 다르면 ×환율.
const orderSettlement = computed(() => {
  const amt = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
  if (!amt) return null
  if (!inputIsConverted.value) return amt
  if (convRate.value == null) return null
  return amt * convRate.value
})

const fetchConvRate = async () => {
  if (!inputIsConverted.value) { convRate.value = null; return }
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/rate?from=${inputCcy.value}&to=${settleCcy.value}`)
    const json: { result: boolean; data?: number } = await res.json()
    if (json.result && json.data != null) convRate.value = Number(json.data)
  } catch { /* prefill 실패 무시 */ }
}

const setInputCurrency = (c: Ccy) => {
  if (inputCcy.value === c) return
  inputCcy.value = c
  priceInput.value = ''
  fetchConvRate()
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

// 배송 목적지(선택) — 지정하면 협력사가 그 국가로 직송. 미지정(빈값)이면 레거시(MD 경유/관리자 수취).
const DESTINATION_OPTIONS: SelectOption[] = [
  { value: '', label: '지정 안 함 (MD 경유/관리자 수취)' },
  { value: 'KR', label: '🇰🇷 한국' },
  { value: 'CN', label: '🇨🇳 중국' },
  { value: 'VN', label: '🇻🇳 베트남' },
]
// 관리자 지정(잠금) 목적지 라벨
const lockedLabel = computed(() =>
  DESTINATION_OPTIONS.find(o => o.value === props.lockedDestination)?.label ?? props.lockedDestination)

const priceInput = ref('')
const exchangeRateInput = ref('')
const paymentTerms = ref('')
const remitted = ref(false)
const deliveryDate = ref('')
const memoInput = ref('')
const destination = ref('') // 배송 목적지 (빈=지정 안 함=레거시 MD 경유/관리자 수취)
const file = ref<File | null>(null)
const errorMsg = ref('')

const convertedKrw = computed(() => {
  if (!needsRate.value) return null
  const settle = orderSettlement.value
  const rate = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
  if (!settle || !rate) return null
  return Math.round(settle * rate)
})
const formatRateInput = () => {
  const num = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
  exchangeRateInput.value = num > 0 ? num.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''
}
const fetchExchangeRate = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/rate?from=${settleCcy.value}&to=KRW`)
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
  // 관리자 지정(상위) 목적지가 있으면 그 값으로 잠금, 없으면 기존/빈값
  destination.value = props.lockedDestination || (init?.destinationCountry ?? '')
  file.value = null
  errorMsg.value = ''
  convRate.value = null
  exchangeRateInput.value = ''
  // 입력 원본(결제와 다른 통화)으로 발주했던 것이면 그 입력통화로, 아니면 결제통화로 prefill
  if (init?.orderSubCurrency && init?.orderSubPriceOriginal != null) {
    inputCcy.value = normCcy(init.orderSubCurrency)
    priceInput.value = formatByCurrency(init.orderSubPriceOriginal, init.orderSubCurrency)
  } else {
    inputCcy.value = settleCcy.value
    const base = isNonKrw.value
      ? (init?.orderPriceOriginal ?? props.quotePrice ?? null)
      : (init?.orderPrice ?? props.quotePrice ?? null)
    priceInput.value = base != null ? formatByCurrency(base, settleCcy.value) : ''
  }
  fetchConvRate() // 입력≠결제면 환율 prefill
  if (needsRate.value) {
    if (init?.exchangeRate != null) {
      exchangeRateInput.value = Number(init.exchangeRate).toLocaleString('en-US', { maximumFractionDigits: 2 })
    } else {
      fetchExchangeRate()
    }
  }
})

const formatPriceInput = () => {
  if (inputDecimal.value) {
    const num = parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    priceInput.value = num > 0 ? formatByCurrency(num, inputCcy.value) : ''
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
  // 발주가 정본(결제통화) 산출 — 입력≠결제면 결제통화로 환산, 입력 원본·환율 동봉
  const rawAmount = inputDecimal.value
    ? parseFloat(priceInput.value.replace(/[^0-9.]/g, ''))
    : Number(priceInput.value.replace(/[^0-9]/g, ''))
  if (!rawAmount || rawAmount <= 0) {
    errorMsg.value = '발주가를 입력해주세요.'
    return
  }
  let orderPrice: number
  let subPayload: { subCurrency?: string; subPriceOriginal?: number; subExchangeRate?: number } = {}
  if (inputIsConverted.value) {
    if (convRate.value == null || convRate.value <= 0) {
      errorMsg.value = '환율을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'
      return
    }
    const conv = rawAmount * convRate.value
    orderPrice = settleCcy.value === 'KRW' ? Math.round(conv) : Math.round(conv * 100) / 100
    subPayload = { subCurrency: inputCcy.value, subPriceOriginal: rawAmount, subExchangeRate: convRate.value }
  } else {
    orderPrice = rawAmount
  }
  let exchangeRate: number | undefined
  if (needsRate.value) {
    exchangeRate = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
    if (!exchangeRate || exchangeRate <= 0) {
      errorMsg.value = '외화(' + settleCcy.value + ') 발주에는 적용 환율을 입력해야 합니다.'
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
    ...(props.showDestination ? { destinationCountry: destination.value } : {}),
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
            {{ moneyText(settleCcy, quotePrice) }}
          </dd>
        </div>
      </dl>

      <div class="space-y-3">
        <div>
          <label class="mb-1 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
            <span>발주가({{ moneyUnit }}) — 필수</span>
            <span v-if="isNonKrw || hasCcyToggle" class="rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">{{ inputCcy }}</span>
            <!-- 입력 통화 토글 (입력통화 ≠ 결제통화일 때) -->
            <span v-if="hasCcyToggle" class="ml-1 inline-flex overflow-hidden rounded border border-gray-300 dark:border-gray-600">
              <button
                type="button"
                :disabled="submitting"
                class="px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="inputCcy === settleCcy ? 'bg-emerald-500 text-white' : 'bg-white text-gray-500 dark:bg-gray-800 dark:text-gray-300'"
                @click="setInputCurrency(settleCcy)"
              >{{ currencySymbol(settleCcy) }} {{ settleCcy }}</button>
              <button
                type="button"
                :disabled="submitting"
                class="px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                :class="inputCcy !== settleCcy ? 'bg-amber-500 text-white' : 'bg-white text-gray-500 dark:bg-gray-800 dark:text-gray-300'"
                @click="partnerInputCcy && setInputCurrency(partnerInputCcy)"
              >{{ currencySymbol(partnerInputCcy) }} {{ partnerInputCcy }}</button>
            </span>
          </label>
          <input
            v-model="priceInput"
            @blur="formatPriceInput"
            :disabled="submitting"
            type="text"
            :inputmode="inputDecimal ? 'decimal' : 'numeric'"
            :placeholder="inputDecimal ? '0.00' : '0'"
            class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
          <!-- 입력→결제 환산 미리보기. 토글 있으면 항상 한 줄(h-4) 예약 — 통화 토글 시 아래 입력들이 안 밀리게 -->
          <p v-if="hasCcyToggle" class="mt-1 h-4 text-[11px] leading-4 text-gray-500 dark:text-gray-400">
            <template v-if="inputIsConverted && convRate == null">환율 조회 중…</template>
            <template v-else-if="inputIsConverted">
              정본 ≈ <span class="font-semibold text-gray-700 dark:text-gray-200">{{ moneyText(settleCcy, orderSettlement ?? 0) }}</span>
              <span class="text-gray-400"> ({{ currencySymbol(inputCcy) }}1 = {{ convRate }} {{ settleCcy }})</span>
            </template>
          </p>
        </div>

        <!-- 결제통화→KRW 회계 환율 (관리자 직접발주 외화 건만). MD 재발주는 KRW 회계가 없어 숨김. -->
        <div v-if="needsRate" class="flex items-end gap-3">
          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">적용 환율 ({{ settleCcy }}→KRW) — 필수</label>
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

        <div v-if="showDestination">
          <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">배송 목적지 — 협력사가 보낼 도착지</label>
          <div v-if="lockedDestination" class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200">
            🔒 {{ lockedLabel }} <span class="text-[11px] text-amber-600 dark:text-amber-400">· 관리자 지정 (변경 불가)</span>
          </div>
          <SelectBox
            v-else
            :options="DESTINATION_OPTIONS"
            :model-value="destination"
            auto-width
            :disabled="submitting"
            @update:model-value="destination = $event"
          />
          <p class="mt-1 text-[11px] text-gray-400">
            <template v-if="lockedDestination">관리자가 지정한 목적지로 직송됩니다.</template>
            <template v-else>지정하면 협력사가 그 국가로 직송(국내 택배/국제 인보이스 자동). 미지정이면 기존 방식(MD 경유/관리자 수취).</template>
          </p>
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
