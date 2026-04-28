<script setup lang="ts">
import { ref, watch, nextTick } from 'vue'
import type { SpEstimateItemDTO } from '../../types/bom'
import type { SelectOption } from '../ui/SelectBox.vue'
import SelectBox from '../ui/SelectBox.vue'
import { formatPrice, getPriceOptions, getPriceSteps, updateItemQty } from '../../services/priceService'
import { authFetch } from '../../services/fetchService'

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const props = defineProps<{
  isOpen: boolean
  mode: 'add' | 'swap'
  currentItem?: SpEstimateItemDTO | null
  searchServerUrl: string
}>()

const emit = defineEmits<{
  close: []
  'select-item': [item: SpEstimateItemDTO]
  'manual-add': []
}>()

const query = ref('')
const results = ref<SpEstimateItemDTO[]>([])
const isSearching = ref(false)
const searched = ref(false)
const searchInput = ref<HTMLInputElement | null>(null)
const pricePopoverIndex = ref<number | null>(null)

watch(() => props.isOpen, (isOpen) => {
  if (isOpen) {
    results.value = []
    searched.value = false
    isSearching.value = false
    pricePopoverIndex.value = null
    query.value = props.mode === 'swap' ? (props.currentItem?.analysisMeta.partNumber?.[0] || '') : ''
    nextTick(() => {
      searchInput.value?.focus()
      if (query.value.trim()) search()
    })
  } else {
    query.value = ''
    results.value = []
    searched.value = false
    pricePopoverIndex.value = null
  }
})

const getDesignator = (item: SpEstimateItemDTO): string => {
  return item.analysisMeta.referencePrefix || item.analysisMeta.number?.[0] || '-'
}

const search = async () => {
  const word = query.value.trim()
  if (!word) return

  isSearching.value = true
  results.value = []
  searched.value = false

  try {
    const res = await authFetch(
      `${props.searchServerUrl}/api/pcbParts/_searchMultiSource?searchWord=${encodeURIComponent(word)}&searchType=keyword`
    )
    const response = await res.json()

    const searchCandidates = (() => {
      const data = response?.data
      if (Array.isArray(data)) {
        return data.map((part: any) => ({ part, source: 'samplepcb' }))
      }
      if (!data || typeof data !== 'object') return []
      return Object.entries(data).reduce((acc: { part: any; source: string }[], [sourceName, sourceData]) => {
        if (!sourceData || typeof sourceData !== 'object') return acc
        const sourceItems = (sourceData as { items?: any[] }).items
        if (Array.isArray(sourceItems)) {
          return [...acc, ...sourceItems.map((part: any) => ({ part, source: sourceName }))]
        }
        return acc
      }, [])
    })()

    if (response.result && searchCandidates.length > 0) {
      results.value = searchCandidates.map((candidate): SpEstimateItemDTO => {
        const sortedPrices = [...(candidate.part.prices || [])].sort((a: any, b: any) => {
          const aIsCT = a.pkg?.toLowerCase().includes('cut tape') || a.pkg?.toUpperCase() === 'CT'
          const bIsCT = b.pkg?.toLowerCase().includes('cut tape') || b.pkg?.toUpperCase() === 'CT'
          if (aIsCT && !bIsCT) return -1
          if (!aIsCT && bIsCT) return 1
          return 0
        })
        const firstPrice = sortedPrices[0]
        const firstStep = firstPrice?.priceSteps?.[0]
        return {
          pcbPartDocId: candidate.part.docId || candidate.part.id || candidate.part._id || '',
          qty: 1,
          analysisMeta: {
            uuid: crypto.randomUUID(),
            incrementNumber: [''],
            number: [''],
            package: [''],
            partNumber: [candidate.part.partName],
            partNumberCandidate: [candidate.part.partName],
            referencePrefix: null,
            referenceValue: props.mode === 'swap' ? (props.currentItem?.analysisMeta.referenceValue || '') : '',
            rowIdx: props.mode === 'swap' ? (props.currentItem?.analysisMeta.rowIdx || 0) : 0,
            value: props.mode === 'swap' ? (props.currentItem?.analysisMeta.value || {}) : {},
            parts: candidate.part,
            source: candidate.source,
            isPcb: true,
            checked: true,
          },
          selectedPrice: {
            qty: 1,
            pkg: firstPrice?.pkg || '',
            breakQuantity: firstStep?.breakQuantity || 1,
            unitPrice: firstStep?.unitPrice ?? 0,
            moq: firstPrice?.moq || 1,
            stock: firstPrice?.stock || 0,
          },
        }
      })
    } else {
      results.value = []
    }
  } catch {
    results.value = []
  } finally {
    isSearching.value = false
    searched.value = true
  }
}

const selectItem = (item: SpEstimateItemDTO) => {
  emit('select-item', item)
  emit('close')
}

const getDisplayPrice = (item: SpEstimateItemDTO): string => {
  if (item.selectedPrice?.unitPrice) {
    return `${formatPrice(item.selectedPrice.unitPrice)}원`
  }
  const part = item.analysisMeta.parts as any
  if (!part) return '-'
  const price = part.prices?.[0]?.priceSteps?.[0]?.unitPrice ?? null
  if (price == null) return '-'
  return `${formatPrice(price)}원`
}

const getSelectBoxOptions = (item: SpEstimateItemDTO): SelectOption[] => {
  const prices = getPriceOptions(item)
  return prices.map((price, index) => ({
    value: `${index}`,
    label: `${price.pkg} ${getPriceSteps(price)}개 이상`,
    data: price,
  }))
}

const getSelectedPkgIndex = (item: SpEstimateItemDTO): string => {
  if (!item.selectedPrice?.pkg || !item.analysisMeta.parts?.prices) return ''
  const prices = getPriceOptions(item)
  const index = prices.findIndex(p => p.pkg === item.selectedPrice?.pkg)
  return index >= 0 ? `${index}` : ''
}

const handlePkgSelect = (item: SpEstimateItemDTO, value: string) => {
  if (!item.analysisMeta.parts?.prices) return
  if (!value) {
    item.selectedPrice = null
    return
  }
  const prices = getPriceOptions(item)
  const index = parseInt(value)
  if (index >= 0 && index < prices.length) {
    const price = prices[index]!
    const step = price.priceSteps?.[0]
    const qty = item.selectedPrice?.qty || step?.breakQuantity || price.moq || 1
    item.selectedPrice = {
      pkg: price.pkg,
      breakQuantity: step?.breakQuantity || 1,
      unitPrice: step?.unitPrice || 0,
      qty,
      moq: price.moq,
      stock: price.stock,
    }
    updateItemQty(item, qty)
  }
}

const togglePricePopover = (index: number) => {
  pricePopoverIndex.value = pricePopoverIndex.value === index ? null : index
}

const closePricePopover = () => {
  pricePopoverIndex.value = null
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
      style="width: 700px; max-width: 90vw; max-height: 80vh;"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700">
        <div>
          <h3 class="text-base font-semibold m-0">{{ mode === 'add' ? '부품 추가' : '부품 교체' }}</h3>
          <p v-if="mode === 'swap' && currentItem" class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            {{ getDesignator(currentItem) }} · 현재: {{ currentItem.analysisMeta.parts?.partName || 'Not Found' }}
          </p>
          <p v-else class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            검색하여 부품을 추가하세요.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border
              border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100
              dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
            @click="emit('manual-add')"
          >
            <svg class="inline w-3 h-3 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            {{ mode === 'swap' ? '수동 교체' : '수동 추가' }}
          </button>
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
      </div>

      <!-- 검색창 -->
      <div class="flex gap-2 px-5 py-3 shrink-0 border-b border-gray-200 dark:border-gray-700">
        <input
          ref="searchInput"
          v-model="query"
          type="text"
          class="flex-1 px-3 py-2 rounded-lg border text-sm outline-none transition-colors
            bg-gray-50 border-gray-300 text-gray-900 placeholder-gray-400 focus:border-indigo-500
            dark:bg-[#12151a] dark:border-gray-600 dark:text-white dark:placeholder-gray-500 dark:focus:border-indigo-400"
          placeholder="MPN, 부품명으로 검색..."
          @keyup.enter="search"
        />
        <button
          class="px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer border-0
            bg-indigo-600 hover:bg-indigo-700 text-white dark:hover:bg-indigo-500"
          :disabled="isSearching"
          @click="search"
        >
          <!-- search / spinner icon -->
          <svg v-if="!isSearching" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <svg v-else class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          검색
        </button>
      </div>

      <!-- 결과 영역 -->
      <div class="flex-1 overflow-auto">
        <!-- 로딩 -->
        <div v-if="isSearching" class="flex items-center justify-center py-16 gap-2 text-gray-500 dark:text-gray-400">
          <svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span class="text-sm">검색 중...</span>
        </div>

        <!-- 결과 없음 -->
        <div v-else-if="searched && results.length === 0" class="flex flex-col items-center justify-center py-16 gap-3">
          <p class="text-sm text-gray-500 dark:text-gray-400 m-0">검색 결과가 없습니다.</p>
          <button
            class="px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer border-0
              bg-emerald-600 hover:bg-emerald-700 text-white dark:hover:bg-emerald-500"
            @click="emit('manual-add')"
          >
            <svg class="inline w-3 h-3 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            {{ mode === 'swap' ? '수동으로 입력해 교체' : '수동으로 입력해 추가' }}
          </button>
        </div>

        <!-- 결과 리스트 -->
        <div v-else-if="results.length" class="divide-y divide-gray-100 dark:divide-gray-700/60">
          <div
            v-for="(item, i) in results"
            :key="i"
            class="flex items-start gap-4 px-4 py-4 transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
          >
            <!-- 출처 + 이미지 -->
            <div class="shrink-0 flex flex-col items-center gap-1" style="min-width: 80px;">
              <span
                v-if="item.analysisMeta.source"
                class="text-[11px] px-1.5 py-0.5 rounded font-medium"
                :class="item.analysisMeta.source === 'digikey'
                  ? 'bg-red-500/15 text-red-500 font-bold'
                  : item.analysisMeta.source === 'samplepcb'
                    ? 'bg-emerald-500/15 text-emerald-500 font-bold'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-700/60 dark:text-gray-400'"
              >
                <img v-if="item.analysisMeta.source === 'digikey'" src="https://www.google.com/s2/favicons?sz=16&domain=digikey.com" class="inline w-3 h-3 mr-0.5" alt="" />
                <img v-else-if="item.analysisMeta.source === 'samplepcb'" src="https://www.google.com/s2/favicons?sz=16&domain=samplepcb.co.kr" class="inline w-3 h-3 mr-0.5" alt="" />
                {{ item.analysisMeta.source === 'digikey' ? 'Digikey' : item.analysisMeta.source === 'samplepcb' ? 'SamplePCB' : item.analysisMeta.source }}
              </span>
              <div class="w-16 h-16 rounded-lg overflow-hidden flex items-center justify-center bg-gray-100 dark:bg-gray-800">
                <img
                  v-if="item.analysisMeta.parts?.serviceType === 'samplepcb' && (item.analysisMeta.parts?.size === 'AXIAL' || item.analysisMeta.parts?.size === 'DIP')"
                  :src="`${samplepcbUrl}/img/pcb/${(item.analysisMeta.parts.size || 'dip').toLowerCase()}.jpg`"
                  :alt="item.analysisMeta.parts?.partName"
                  class="max-w-full max-h-full object-contain"
                />
                <img
                  v-else-if="item.analysisMeta.parts?.photoUrl"
                  :src="item.analysisMeta.parts.photoUrl"
                  :alt="item.analysisMeta.parts?.partName"
                  class="max-w-full max-h-full object-contain"
                />
                <svg v-else class="w-5 h-5 text-gray-300 dark:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25z" />
                </svg>
              </div>
            </div>

            <!-- 부품 상세 -->
            <div class="flex-1 min-w-0">
              <div class="font-semibold text-sm text-gray-900 dark:text-gray-100">
                {{ item.analysisMeta.parts?.partName }}
              </div>
              <div class="flex items-center gap-2 text-xs mt-0.5">
                <span class="text-gray-500 dark:text-gray-400">{{ item.analysisMeta.parts?.manufacturerName }}</span>
                <a
                  v-if="item.analysisMeta.parts?.datasheetUrl"
                  :href="item.analysisMeta.parts.datasheetUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-0.5 no-underline transition-colors text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300"
                  @click.stop
                >
                  <svg class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  </svg>
                  데이터시트
                </a>
              </div>
              <div v-if="item.analysisMeta.parts?.description" class="text-xs mt-1 truncate text-gray-400 dark:text-gray-500">
                {{ item.analysisMeta.parts.description }}
              </div>
              <div v-if="item.analysisMeta.parts?.partsPackaging || item.analysisMeta.parts?.size" class="flex items-center gap-2 mt-1 text-[11px] text-gray-400 dark:text-gray-500">
                <span>{{ item.analysisMeta.parts?.partsPackaging || item.analysisMeta.parts?.size }}</span>
              </div>
            </div>

            <!-- MOQ / Stock -->
            <div class="shrink-0 text-right" style="min-width: 60px;">
              <div class="text-xs text-gray-400 dark:text-gray-500">MOQ</div>
              <div class="text-sm font-medium text-gray-700 dark:text-gray-300">
                {{ item.selectedPrice?.moq ?? '-' }}
              </div>
              <div class="text-xs mt-2 text-gray-400 dark:text-gray-500">재고</div>
              <div class="text-sm font-medium text-gray-700 dark:text-gray-300">
                {{ item.selectedPrice?.stock != null ? formatPrice(item.selectedPrice.stock) : '-' }}
              </div>
            </div>

            <!-- 단가 / 패키지 -->
            <div class="shrink-0 relative flex flex-col items-end gap-1" style="min-width: 150px;">
              <div class="text-base font-bold text-gray-900 dark:text-gray-100">
                {{ getDisplayPrice(item) }}
              </div>
              <SelectBox
                v-if="item.analysisMeta.parts?.prices?.length"
                :options="getSelectBoxOptions(item)"
                :model-value="getSelectedPkgIndex(item)"
                placeholder="패키지 선택"
                :show-empty-option="true"
                empty-option-label="패키지 선택"
                @update:model-value="handlePkgSelect(item, $event)"
                @click.stop
              />
              <button
                v-if="item.analysisMeta.parts?.prices?.length"
                class="text-[11px] bg-transparent border-none cursor-pointer underline pt-1
                  text-indigo-500 hover:text-indigo-600 dark:text-indigo-400 dark:hover:text-indigo-300"
                @click.stop="togglePricePopover(i)"
              >
                <svg class="inline w-3 h-3 mr-0.5 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                </svg>
                가격 상세
              </button>
              <!-- 가격 팝오버 -->
              <div
                v-if="pricePopoverIndex === i"
                class="absolute right-0 top-full mt-1 z-20 rounded-lg border shadow-lg p-3 text-left
                  bg-white border-gray-200 dark:bg-[#1a1d23] dark:border-gray-600"
                style="min-width: 200px;"
              >
                <div class="flex items-center justify-between mb-2">
                  <span class="text-xs font-medium text-gray-700 dark:text-gray-300">가격표</span>
                  <button
                    class="text-xs bg-transparent border-none cursor-pointer text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                    @click.stop="closePricePopover"
                  >
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <template v-for="(price, pIdx) in item.analysisMeta.parts?.prices" :key="pIdx">
                  <div class="text-[11px] font-medium mt-1 mb-0.5 text-gray-500 dark:text-gray-400">
                    {{ price.pkg }}
                  </div>
                  <div
                    v-for="(step, sIdx) in price.priceSteps"
                    :key="`${pIdx}-${sIdx}`"
                    class="flex justify-between gap-4 py-0.5 text-xs text-gray-600 dark:text-gray-400"
                  >
                    <span>{{ step.breakQuantity }}개:</span>
                    <span class="font-medium text-gray-800 dark:text-gray-200">{{ formatPrice(step.unitPrice) }}원</span>
                  </div>
                </template>
              </div>
            </div>

            <!-- 액션 버튼 -->
            <div class="shrink-0 flex flex-col items-end">
              <button
                v-if="mode === 'add'"
                class="px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer border-0
                  bg-emerald-50 text-emerald-600 hover:bg-emerald-100
                  dark:bg-emerald-600/30 dark:text-emerald-300 dark:hover:bg-emerald-600/60"
                @click="selectItem(item)"
              >
                <svg class="inline w-3 h-3 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
                추가
              </button>
              <button
                v-else
                class="px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer border-0
                  bg-indigo-50 text-indigo-600 hover:bg-indigo-100
                  dark:bg-indigo-600/30 dark:text-indigo-300 dark:hover:bg-indigo-600/60"
                @click="selectItem(item)"
              >
                <svg class="inline w-3 h-3 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
                </svg>
                선택
              </button>
            </div>
          </div>
        </div>

        <!-- 초기 상태 -->
        <div v-else class="flex items-center justify-center py-16 text-sm text-gray-400 dark:text-gray-500">
          부품명 또는 MPN을 입력하여 검색하세요.
        </div>
      </div>
    </div>
  </div>
</template>
