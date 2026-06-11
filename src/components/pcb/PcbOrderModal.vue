<script setup lang="ts">
import { ref, watch } from 'vue'
import SelectBox from '../ui/SelectBox.vue'
import type { SelectOption } from '../ui/SelectBox.vue'

export interface PcbOrderInitial {
  orderPrice: number | null
  paymentTerms: string | null
  remitted: boolean
  deliveryDate: string | null // YYYY-MM-DD
  memo: string | null
}

export interface PcbOrderSubmit {
  orderPrice: number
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
  quotePrice?: number | null // 협력사 견적가 (참고 표시 + 발주가 기본값)
  initial?: PcbOrderInitial | null // 기존 발주서 수정 시 프리필
  submitting?: boolean
}>()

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
const paymentTerms = ref('')
const remitted = ref(false)
const deliveryDate = ref('')
const memoInput = ref('')
const file = ref<File | null>(null)
const errorMsg = ref('')

watch(() => props.isOpen, (open) => {
  if (!open) return
  const init = props.initial
  const basePrice = init?.orderPrice ?? props.quotePrice ?? null
  priceInput.value = basePrice != null ? basePrice.toLocaleString('ko-KR') : ''
  paymentTerms.value = init?.paymentTerms ?? ''
  remitted.value = init?.remitted ?? false
  deliveryDate.value = init?.deliveryDate ?? ''
  memoInput.value = init?.memo ?? ''
  file.value = null
  errorMsg.value = ''
})

const formatPriceInput = () => {
  const num = Number(priceInput.value.replace(/[^0-9]/g, ''))
  priceInput.value = num > 0 ? num.toLocaleString('ko-KR') : ''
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
  const orderPrice = Number(priceInput.value.replace(/[^0-9]/g, ''))
  if (!orderPrice) {
    errorMsg.value = '발주가를 입력해주세요.'
    return
  }
  errorMsg.value = ''
  emit('submit', {
    orderPrice,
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
          <dd class="tabular-nums text-gray-900 dark:text-white">{{ quotePrice.toLocaleString('ko-KR') }}원</dd>
        </div>
      </dl>

      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">발주가(원) — 필수</label>
          <input
            v-model="priceInput"
            @blur="formatPriceInput"
            :disabled="submitting"
            type="text"
            inputmode="numeric"
            placeholder="0"
            class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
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
