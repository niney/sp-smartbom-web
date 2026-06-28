<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import SelectBox from '../ui/SelectBox.vue'
import type { SelectOption } from '../ui/SelectBox.vue'

export interface PurchaseOrderGroup {
  estimateDocumentId: number
  mbNo: number
  partnerName: string
  itemCount: number
  /** 외부 공급사(Mouser/DigiKey 등): 결제조건/송금/첨부 미사용, 발주 후 카트/리스트 담기로 진행 */
  isExternal?: boolean
}

export interface PurchaseOrderGroupSubmit {
  estimateDocumentId: number
  mbNo: number
  file: File | null
  paymentTerms: string
  remitted: boolean
}

const props = defineProps<{
  isOpen: boolean
  groups: PurchaseOrderGroup[]
  submitting?: boolean
}>()

const emit = defineEmits<{
  close: []
  submit: [groupSubmits: PurchaseOrderGroupSubmit[]]
}>()

const PAYMENT_TERMS_OPTIONS: SelectOption[] = [
  { value: 'T/T in Advance', label: 'T/T in Advance' },
  { value: 'NET30 DAYS', label: 'NET30 DAYS' },
  { value: '50% PRE-PAID', label: '50% PRE-PAID' },
]

const fileMap = ref<Map<string, File>>(new Map())
const paymentTermsMap = ref<Map<string, string>>(new Map())
const remittedMap = ref<Map<string, boolean>>(new Map())

const keyOf = (g: { estimateDocumentId: number; mbNo: number }) =>
  `${g.estimateDocumentId}_${g.mbNo}`

// 협력사 / 외부 공급사 섹션 분리
const regularGroups = computed(() => props.groups.filter(g => !g.isExternal))
const externalGroups = computed(() => props.groups.filter(g => g.isExternal))

// 외부 공급사 발주 후 이어지는 담기 단계 안내(공급사별)
const externalHint = (g: PurchaseOrderGroup): string =>
  g.mbNo === 6253 ? '발주 후 카트 담기 → mouser.com'
    : g.mbNo === 6035 ? '발주 후 리스트 열기 → digikey.com'
      : '발주 후 담기'

watch(() => props.isOpen, (open) => {
  if (open) {
    fileMap.value = new Map()
    paymentTermsMap.value = new Map()
    remittedMap.value = new Map()
  }
})

const onFileChange = (group: PurchaseOrderGroup, e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  const next = new Map(fileMap.value)
  if (file) next.set(keyOf(group), file)
  else next.delete(keyOf(group))
  fileMap.value = next
}

const removeFile = (group: PurchaseOrderGroup) => {
  const next = new Map(fileMap.value)
  next.delete(keyOf(group))
  fileMap.value = next
}

const setPaymentTerms = (group: PurchaseOrderGroup, value: string) => {
  const next = new Map(paymentTermsMap.value)
  next.set(keyOf(group), value)
  paymentTermsMap.value = next
}

const toggleRemitted = (group: PurchaseOrderGroup, e: Event) => {
  const input = e.target as HTMLInputElement
  const next = new Map(remittedMap.value)
  next.set(keyOf(group), input.checked)
  remittedMap.value = next
}

const handleSubmit = () => {
  if (props.submitting) return
  const result: PurchaseOrderGroupSubmit[] = props.groups.map(g => ({
    estimateDocumentId: g.estimateDocumentId,
    mbNo: g.mbNo,
    file: fileMap.value.get(keyOf(g)) ?? null,
    paymentTerms: paymentTermsMap.value.get(keyOf(g)) ?? '',
    remitted: remittedMap.value.get(keyOf(g)) ?? false,
  }))
  emit('submit', result)
}

const formatSize = (size: number): string => {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="!submitting && emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 720px; max-width: 90vw; max-height: 80vh;"
    >
      <div class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700">
        <div>
          <h3 class="text-base font-semibold m-0">발주서 생성</h3>
          <p class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            발주서 {{ groups.length }}건 — 협력사는 결제조건/송금·첨부(선택), 외부 공급사는 발주 후 담기로 진행됩니다
          </p>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer
            text-gray-400 hover:text-gray-700 hover:bg-gray-100
            dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10
            disabled:opacity-40 disabled:cursor-not-allowed"
          :disabled="submitting"
          @click="emit('close')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div class="flex-1 overflow-auto px-5 py-4">
        <!-- 협력사 발주서: 결제조건/송금/첨부 -->
        <div v-if="regularGroups.length" class="mb-4">
          <div class="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-2">협력사 ({{ regularGroups.length }})</div>
          <ul class="flex flex-col gap-2">
          <li
            v-for="group in regularGroups"
            :key="keyOf(group)"
            class="flex flex-col gap-2 px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/[0.03]"
          >
            <div class="flex items-center gap-3">
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium truncate">{{ group.partnerName || `mb_no ${group.mbNo}` }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400">{{ group.itemCount }}개 항목</div>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <template v-if="fileMap.get(keyOf(group))">
                  <span class="text-xs text-gray-700 dark:text-gray-300 max-w-[180px] truncate" :title="fileMap.get(keyOf(group))!.name">
                    {{ fileMap.get(keyOf(group))!.name }}
                  </span>
                  <span class="text-[11px] text-gray-500 dark:text-gray-400">
                    {{ formatSize(fileMap.get(keyOf(group))!.size) }}
                  </span>
                  <button
                    class="text-xs px-2 py-1 rounded border cursor-pointer
                      border-gray-300 text-gray-600 hover:bg-gray-100
                      dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10
                      disabled:opacity-40 disabled:cursor-not-allowed"
                    :disabled="submitting"
                    @click="removeFile(group)"
                  >
                    제거
                  </button>
                </template>
                <label
                  v-else
                  class="text-xs px-3 py-1.5 rounded border cursor-pointer
                    border-gray-300 text-gray-700 hover:bg-gray-100
                    dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/10"
                  :class="submitting ? 'opacity-40 pointer-events-none' : ''"
                >
                  파일 선택
                  <input
                    type="file"
                    class="hidden"
                    :disabled="submitting"
                    @change="onFileChange(group, $event)"
                  />
                </label>
              </div>
            </div>

            <div class="flex items-center gap-3 pl-1">
              <div class="flex items-center gap-2">
                <span class="text-xs text-gray-600 dark:text-gray-400 shrink-0">결제조건</span>
                <SelectBox
                  :options="PAYMENT_TERMS_OPTIONS"
                  :model-value="paymentTermsMap.get(keyOf(group)) ?? ''"
                  placeholder="선택"
                  show-empty-option
                  empty-option-label="선택 안함"
                  auto-width
                  :disabled="submitting"
                  @update:model-value="setPaymentTerms(group, $event)"
                />
              </div>

              <label
                class="flex items-center gap-1.5 text-xs cursor-pointer select-none"
                :class="submitting ? 'opacity-40 pointer-events-none' : ''"
              >
                <input
                  type="checkbox"
                  class="w-3.5 h-3.5 cursor-pointer accent-indigo-600"
                  :checked="remittedMap.get(keyOf(group)) ?? false"
                  :disabled="submitting"
                  @change="toggleRemitted(group, $event)"
                />
                <span class="text-gray-700 dark:text-gray-200">송금 완료</span>
              </label>
            </div>
          </li>
          </ul>
        </div>

        <!-- 외부 공급사(API 카트/리스트): 결제·첨부 없음, 발주 후 담기 단계 -->
        <div v-if="externalGroups.length">
          <div class="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-2">
            외부 공급사 · API 카트/리스트 ({{ externalGroups.length }})
          </div>
          <ul class="flex flex-col gap-2">
            <li
              v-for="group in externalGroups"
              :key="keyOf(group)"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-500/[0.04]"
            >
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium truncate">{{ group.partnerName || `mb_no ${group.mbNo}` }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400">{{ group.itemCount }}개 항목</div>
              </div>
              <div class="text-xs text-blue-600 dark:text-blue-400 shrink-0">{{ externalHint(group) }}</div>
            </li>
          </ul>
          <p class="text-[11px] text-gray-400 mt-2">
            외부 공급사는 결제·첨부가 없으며, 발주 후 카트/리스트 담기 단계가 이어집니다.
          </p>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <button
          class="text-sm px-4 py-2 rounded border cursor-pointer
            border-gray-300 text-gray-700 hover:bg-gray-100
            dark:border-gray-600 dark:text-gray-200 dark:hover:bg-white/10
            disabled:opacity-40 disabled:cursor-not-allowed"
          :disabled="submitting"
          @click="emit('close')"
        >
          취소
        </button>
        <button
          class="text-sm px-4 py-2 rounded text-white cursor-pointer
            bg-indigo-600 hover:bg-indigo-700
            disabled:opacity-50 disabled:cursor-not-allowed
            inline-flex items-center gap-2"
          :disabled="submitting"
          @click="handleSubmit"
        >
          <svg v-if="submitting" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          {{ submitting ? '발주 처리중...' : '발주' }}
        </button>
      </div>
    </div>
  </div>
</template>
