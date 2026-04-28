<script setup lang="ts">
import { ref, watch, nextTick, computed } from 'vue'
import type { SpEstimateItemDTO, Part, PcbPartsSearch, CCResult } from '../../types/bom'
import { authFetch } from '../../services/fetchService'

const props = withDefaults(defineProps<{
  isOpen: boolean
  searchServerUrl: string
  mode?: 'add' | 'swap'
  currentItem?: SpEstimateItemDTO | null
}>(), {
  mode: 'add',
  currentItem: null,
})

const emit = defineEmits<{
  close: []
  'select-item': [item: SpEstimateItemDTO]
}>()

const partName = ref('')
const manufacturerName = ref('')
const description = ref('')
const pkg = ref('')
const qty = ref(1)
const unitPrice = ref(0)
const moq = ref<number | null>(null)
const stock = ref<number | null>(null)
const datasheetUrl = ref('')
const photoUrl = ref('')
const memo = ref('')

const saving = ref(false)
const errorMessage = ref('')

const partNameInput = ref<HTMLInputElement | null>(null)

const canSave = computed(() =>
  partName.value.trim().length > 0
  && manufacturerName.value.trim().length > 0
  && qty.value > 0
  && unitPrice.value >= 0,
)

const resetForm = () => {
  partName.value = ''
  manufacturerName.value = ''
  description.value = ''
  pkg.value = ''
  qty.value = 1
  unitPrice.value = 0
  moq.value = null
  stock.value = null
  datasheetUrl.value = ''
  photoUrl.value = ''
  memo.value = ''
  errorMessage.value = ''
}

const prefillFromCurrent = () => {
  const cur = props.currentItem
  if (!cur) return
  const part = cur.analysisMeta.parts
  partName.value = cur.analysisMeta.partNumber?.[0] || part?.partName || ''
  manufacturerName.value = part?.manufacturerName || ''
  description.value = part?.description || ''
  pkg.value = cur.selectedPrice?.pkg || part?.partsPackaging || ''
  qty.value = cur.selectedPrice?.qty || cur.analysisMeta.qty || 1
  unitPrice.value = cur.selectedPrice?.unitPrice || 0
  moq.value = cur.selectedPrice?.moq ?? part?.moq ?? null
  stock.value = cur.selectedPrice?.stock ?? null
  datasheetUrl.value = part?.datasheetUrl || ''
  photoUrl.value = part?.photoUrl || ''
  memo.value = part?.memo || ''
}

watch(() => props.isOpen, (isOpen) => {
  if (isOpen) {
    resetForm()
    if (props.mode === 'swap') prefillFromCurrent()
    nextTick(() => partNameInput.value?.focus())
  }
})

const fetchSavedDocId = async (name: string, manufacturer: string): Promise<{ docId: string; part: any } | null> => {
  try {
    const url = `${props.searchServerUrl}/api/pcbParts/_searchExactMatch`
      + `?partName=${encodeURIComponent(name)}`
      + `&manufacturerName=${encodeURIComponent(manufacturer)}`
    const res = await authFetch(url)
    const json: CCResult<any> = await res.json()
    if (!json.result || !json.data) return null
    const part = Array.isArray(json.data) ? json.data[0] : json.data
    if (!part) return null
    const docId = part.docId || part.id || part._id || ''
    return docId ? { docId, part } : null
  } catch {
    return null
  }
}

const handleSave = async () => {
  if (!canSave.value || saving.value) return
  saving.value = true
  errorMessage.value = ''

  const trimmedName = partName.value.trim()
  const trimmedManufacturer = manufacturerName.value.trim()
  const pkgValue = pkg.value.trim() || 'Manual'
  const qtyValue = qty.value
  const unitPriceValue = unitPrice.value
  const moqValue = moq.value ?? 1
  const stockValue = stock.value ?? 0

  const payload: PcbPartsSearch = {
    serviceType: 'samplepcb',
    partName: trimmedName,
    manufacturerName: trimmedManufacturer,
    description: description.value.trim() || null,
    partsPackaging: pkgValue,
    moq: moqValue,
    datasheetUrl: datasheetUrl.value.trim() || null,
    photoUrl: photoUrl.value.trim() || null,
    memo: memo.value.trim() || null,
    prices: [{
      distributor: 'manual',
      pkg: pkgValue,
      moq: moqValue,
      stock: stockValue,
      priceSteps: [{ breakQuantity: qtyValue, unitPrice: unitPriceValue }],
    }],
  }

  try {
    const res = await authFetch(`${props.searchServerUrl}/api/pcbParts/_savePart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json: CCResult<any> = await res.json()
    if (!json.result) {
      errorMessage.value = json.message || '저장에 실패하였습니다.'
      return
    }

    let docId: string = ''
    let savedPart: any = json.data
    if (savedPart && typeof savedPart === 'object') {
      docId = savedPart.docId || savedPart.id || savedPart._id || ''
    }

    if (!docId) {
      const fallback = await fetchSavedDocId(trimmedName, trimmedManufacturer)
      if (fallback) {
        docId = fallback.docId
        savedPart = fallback.part
      }
    }

    if (!docId) {
      errorMessage.value = '부품 docId를 가져오지 못했습니다.'
      return
    }

    const part: Part = {
      ...(savedPart || {}),
      id: docId,
      partName: trimmedName,
      manufacturerName: trimmedManufacturer,
      description: description.value.trim() || null,
      datasheetUrl: datasheetUrl.value.trim() || null,
      photoUrl: photoUrl.value.trim() || null,
      partsPackaging: pkgValue,
      moq: moqValue,
      prices: savedPart?.prices?.length ? savedPart.prices : [{
        distributor: 'manual',
        pkg: pkgValue,
        moq: moqValue,
        stock: stockValue,
        sku: '',
        updatedDate: null,
        priceSteps: [{ breakQuantity: qtyValue, unitPrice: unitPriceValue }],
      }],
      serviceType: 'samplepcb',
    } as Part

    const newItem: SpEstimateItemDTO = {
      pcbPartDocId: docId,
      qty: qtyValue,
      analysisMeta: {
        uuid: crypto.randomUUID(),
        incrementNumber: [''],
        number: [''],
        package: [pkgValue],
        partNumber: [trimmedName],
        partNumberCandidate: [trimmedName],
        referencePrefix: null,
        referenceValue: '',
        rowIdx: 0,
        value: {},
        parts: part,
        source: 'manual',
        isPcb: true,
        checked: true,
        qty: qtyValue,
      },
      selectedPrice: {
        pkg: pkgValue,
        breakQuantity: qtyValue,
        unitPrice: unitPriceValue,
        qty: qtyValue,
        moq: moqValue,
        stock: stockValue,
      },
    }

    emit('select-item', newItem)
    emit('close')
  } catch (e) {
    console.error('[PartManualAdd] save failed:', e)
    errorMessage.value = '저장 중 오류가 발생했습니다.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 640px; max-width: 92vw; max-height: 86vh;"
    >
      <div class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700">
        <div>
          <h3 class="text-base font-semibold m-0">{{ mode === 'swap' ? '부품 수동 교체' : '부품 수동 추가' }}</h3>
          <p v-if="mode === 'swap' && currentItem" class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            현재: {{ currentItem.analysisMeta.parts?.partName || currentItem.analysisMeta.partNumber?.[0] || 'Not Found' }}
          </p>
          <p v-else class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            검색에 없는 부품을 직접 입력해 견적에 추가합니다.
          </p>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer border-0
            bg-transparent text-gray-400 hover:text-gray-700 hover:bg-gray-100
            dark:hover:text-white dark:hover:bg-white/10"
          @click="emit('close')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div class="flex-1 overflow-auto px-5 py-4 space-y-4">
        <div class="grid grid-cols-2 gap-3">
          <label class="col-span-2 flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">
              MPN (부품명) <span class="text-red-500">*</span>
            </span>
            <input
              ref="partNameInput"
              v-model="partName"
              type="text"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="예: STM32F103C8T6"
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">
              제조사 <span class="text-red-500">*</span>
            </span>
            <input
              v-model="manufacturerName"
              type="text"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="예: STMicroelectronics"
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">패키징</span>
            <input
              v-model="pkg"
              type="text"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="예: Cut Tape, Reel, Tube"
            />
          </label>

          <label class="col-span-2 flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">설명</span>
            <input
              v-model="description"
              type="text"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="간단한 부품 설명"
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">
              수량 <span class="text-red-500">*</span>
            </span>
            <input
              v-model.number="qty"
              type="number"
              min="1"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:focus:border-indigo-400"
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">
              단가(원) <span class="text-red-500">*</span>
            </span>
            <input
              v-model.number="unitPrice"
              type="number"
              min="0"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:focus:border-indigo-400"
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">MOQ</span>
            <input
              v-model.number="moq"
              type="number"
              min="0"
              placeholder="기본 1"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:focus:border-indigo-400"
            />
          </label>

          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">재고</span>
            <input
              v-model.number="stock"
              type="number"
              min="0"
              placeholder="기본 0"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:focus:border-indigo-400"
            />
          </label>

          <label class="col-span-2 flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">데이터시트 URL</span>
            <input
              v-model="datasheetUrl"
              type="url"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="https://..."
            />
          </label>

          <label class="col-span-2 flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">사진 URL</span>
            <input
              v-model="photoUrl"
              type="url"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="https://..."
            />
          </label>

          <label class="col-span-2 flex flex-col gap-1">
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">메모</span>
            <textarea
              v-model="memo"
              rows="2"
              class="px-3 py-2 rounded-lg border text-sm outline-none transition-colors resize-none
                bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
                dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
              placeholder="필요시 입력"
            ></textarea>
          </label>
        </div>

        <div
          v-if="errorMessage"
          class="px-3 py-2 rounded-lg text-xs bg-red-50 text-red-600 border border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30"
        >
          {{ errorMessage }}
        </div>
      </div>

      <div class="flex items-center justify-end gap-2 px-5 py-4 border-t shrink-0 border-gray-200 dark:border-gray-700">
        <button
          class="px-4 py-2 rounded-lg border text-sm font-medium transition-colors cursor-pointer
            border-gray-200 text-gray-600 hover:bg-gray-50
            dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
          :disabled="saving"
          @click="emit('close')"
        >
          취소
        </button>
        <button
          class="px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer border-0 disabled:opacity-50 disabled:cursor-not-allowed
            bg-emerald-600 hover:bg-emerald-700 text-white dark:hover:bg-emerald-500"
          :disabled="!canSave || saving"
          @click="handleSave"
        >
          <svg v-if="saving" class="inline w-3.5 h-3.5 mr-1 -mt-0.5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <svg v-else class="inline w-3 h-3 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          {{ saving ? '저장 중...' : (mode === 'swap' ? '저장 후 교체' : '저장 후 추가') }}
        </button>
      </div>
    </div>
  </div>
</template>
