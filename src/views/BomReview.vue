<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { PcbItem, SpItem, CCResult, OrderSummary, SpPartnerOrder, SpEstimateDetailDTO } from '../types/bom'
import { useResizePanel } from '../composables/useResizePanel'
import { useScrollSync } from '../composables/useScrollSync'
import { getSalePrice, calculateMarginSummary } from '../services/priceService'
import { getCookie, setCookie } from '../services/cookieService'
import { authFetch } from '../services/fetchService'
import BomOriginTable from '../components/bom/BomOriginTable.vue'
import BomResultTable from '../components/bom/BomResultTable.vue'
import BomDetailTable from '../components/bom/BomDetailTable.vue'
import BomOrderPanel from '../components/bom/BomOrderPanel.vue'
import ToastMessage from '../components/ui/ToastMessage.vue'
import PartSearchModal from '../components/bom/PartSearchModal.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import { useToast } from '../composables/useToast'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const itId = route.params.itId as string
const loading = ref(false)
const estimateId = ref<number | null>(null)
const itName = ref('')
const pcbItemList = ref<PcbItem[]>([])
const showOriginPanel = ref(getCookie('bom_show_origin') !== 'false')
const viewMode = ref<'basic' | 'detail'>((getCookie('bom_view_mode') as 'basic' | 'detail') || 'detail')

watch(showOriginPanel, (v) => setCookie('bom_show_origin', String(v)))
watch(viewMode, (v) => setCookie('bom_view_mode', v))

// 주문 요약
const orderSummary = ref<OrderSummary>({
  quantity: 0,
  expectedDelivery: '2주',
  totalAmount: 0,
  shippingFee: 30000,
  managementFee: 25000,
  finalAmount: 0,
})

// Analysis 카운트
const pcbItemCount = computed(() => pcbItemList.value.filter(i => i.isPcb).length)
const matchedCount = computed(() => pcbItemList.value.filter(i => i.isPcb && i.parts).length)
const unmatchedCount = computed(() => pcbItemCount.value - matchedCount.value)
const matchedPercent = computed(() =>
  pcbItemCount.value > 0 ? Math.round((matchedCount.value / pcbItemCount.value) * 100) : 0
)

// 선택 상태 (item.checked에서 파생)
const selectedRows = computed(() => {
  const set = new Set<number>()
  pcbItemList.value.forEach((item, idx) => {
    if (item.checked && !item.deleted) set.add(idx)
  })
  return set
})

const deletedCount = computed(() =>
  pcbItemList.value.filter(item => item.deleted).length
)

const toggleSelect = (index: number) => {
  const item = pcbItemList.value[index]
  if (item) {
    item.checked = !item.checked
  }
}

const toggleSelectAll = () => {
  const pcbItems = pcbItemList.value.filter(item => item.isPcb === true && !item.deleted)
  const allChecked = pcbItems.every(item => item.checked)
  pcbItemList.value.forEach(item => {
    if (item.isPcb === true && !item.deleted) {
      item.checked = !allChecked
    }
  })
}

const deleteRow = (index: number) => {
  pcbItemList.value[index]!.deleted = true
  pcbItemList.value[index]!.checked = false
}

const restoreAll = () => {
  pcbItemList.value.forEach(item => { item.deleted = false })
}

// 부품 검색 모달
const partSearchOpen = ref(false)
const partSearchMode = ref<'add' | 'swap'>('add')
const partSwapTarget = ref<{ item: PcbItem; index: number } | null>(null)

const openPartAdd = () => {
  partSearchMode.value = 'add'
  partSwapTarget.value = null
  partSearchOpen.value = true
}

const openPartSwap = (item: PcbItem, index: number) => {
  partSearchMode.value = 'swap'
  partSwapTarget.value = { item, index }
  partSearchOpen.value = true
}

const handlePartSelected = (selectedItem: PcbItem) => {
  if (partSearchMode.value === 'add') {
    selectedItem.rowIdx = pcbItemList.value.length
    pcbItemList.value.push(selectedItem)
    showToast('부품이 추가되었습니다.')
  } else if (partSwapTarget.value) {
    const target = pcbItemList.value[partSwapTarget.value.index]
    if (target) {
      target.parts = selectedItem.parts
      target.source = selectedItem.source
      target.partNumber = selectedItem.partNumber
      target.partNumberCandidate = selectedItem.partNumberCandidate
      target.selectedPrice = selectedItem.selectedPrice
    }
    showToast('부품이 교체되었습니다.')
  }
  partSearchOpen.value = false
}

// 협력사 견적요청 모달
const partnerQuoteOpen = ref(false)

const handlePartnerQuoteSubmit = async (partners: { mb_no: string }[]) => {
  if (!itId) {
    showToast('견적요청에 필요한 정보가 없습니다.', 'error')
    return
  }
  try {
    const pcbItems = pcbItemList.value.filter(item => item.isPcb && !item.deleted)
    const metaItemMap: Record<string, object> = {}
    for (const item of pcbItems) {
      metaItemMap[item.uuid] = {}
    }
    const metaItemJson = JSON.stringify(metaItemMap)

    const batchBody: SpPartnerOrder[] = partners.map(p => ({
      itId,
      partnerMbNo: Number(p.mb_no),
      metaItem: metaItemJson,
    }))

    const response = await authFetch(`${searchServerUrl}/api/spPartnerOrders/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batchBody),
    })
    const result: CCResult<SpPartnerOrder[]> = await response.json()
    if (result.result) {
      showToast(`${partners.length}개 협력사에 견적요청을 전송했습니다.`, 'success')
    } else {
      showToast('견적요청 전송에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('[PartnerQuote] 견적요청 실패:', e)
    showToast('견적요청 전송에 실패하였습니다.', 'error')
  } finally {
    partnerQuoteOpen.value = false
  }
}

// 금액 계산 (판매가 기준, 소수점 반올림)
const totalAmount = computed(() =>
  Math.round(
    pcbItemList.value
      .filter((_, idx) => selectedRows.value.has(idx))
      .filter(item => item.selectedPrice)
      .reduce((sum, item) => {
        const sale = getSalePrice(item, orderSummary.value.globalMarginRate)
        const qty = item.selectedPrice!.qty
        return sum + sale * qty
      }, 0)
  )
)

const finalAmount = computed(() =>
  totalAmount.value + orderSummary.value.shippingFee + orderSummary.value.managementFee
)

const marginSummary = computed(() =>
  calculateMarginSummary(pcbItemList.value, selectedRows.value, orderSummary.value.globalMarginRate)
)

// 컴포넌트 refs
const originTableComp = ref<InstanceType<typeof BomOriginTable> | null>(null)
const resultTableComp = ref<InstanceType<typeof BomResultTable> | null>(null)

// 리사이즈
const resizePanel = useResizePanel()
const { originWidthPercent, isResizing, onDividerPointerDown } = resizePanel

// 원본 데이터 상태
const hasOriginData = computed(() =>
  pcbItemList.value.some(item => (item.originRowValues?.length || 0) > 0)
)
const isOriginVisible = computed(() => showOriginPanel.value && hasOriginData.value)

const originColumns = computed(() => {
  let max = 0
  for (const item of pcbItemList.value) {
    const len = item.originRowValues?.length || 0
    if (len > max) max = len
  }
  return Array.from({ length: Math.max(max, 1) }, (_, i) => i)
})

// 스크롤 동기화
const {
  expandedRows,
  originScrollRef,
  resultScrollRef,
  toggleRow,
  syncScroll,
  syncRowHeights,
  setOriginRowRef,
  setResultRowRef,
  setOriginExpandRef,
  setResultExpandRef,
} = useScrollSync({ pcbItemList, isOriginVisible })

// 자식 컴포넌트 scroll ref 연결
watch(originTableComp, (comp) => {
  originScrollRef.value = comp?.scrollEl ?? null
}, { flush: 'post' })

watch(resultTableComp, (comp) => {
  resultScrollRef.value = comp?.scrollEl ?? null
}, { flush: 'post' })

// 저장
const saving = ref(false)

const { showToast } = useToast()

const handleSave = async () => {
  if (saving.value) return
  saving.value = true
  try {
    const items = pcbItemList.value.map(item => {
      const { selectedPrice, ...meta } = item
      return {
        pcbPartDocId: item.parts?.id || item.parts?._id || '',
        qty: selectedPrice?.qty || item.qty || 0,
        analysisMeta: JSON.stringify(meta),
        selectedPrice: JSON.stringify(selectedPrice),
      }
    })

    const res = await authFetch(`${searchServerUrl}/api/spEstimates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId,
        itName: itName.value,
        itPrice: finalAmount.value,
        expectedDelivery: orderSummary.value.expectedDelivery,
        shippingFee: orderSummary.value.shippingFee,
        managementFee: orderSummary.value.managementFee,
        totalAmount: totalAmount.value,
        finalAmount: finalAmount.value,
        memo: orderSummary.value.memo,
        globalMarginRate: orderSummary.value.globalMarginRate,
        items,
      }),
    })

    const json: CCResult<SpEstimateDetailDTO> = await res.json()
    if (json.result) {
      estimateId.value = json.data.id
      showToast('저장되었습니다.', 'success')
    } else {
      showToast('저장에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to save:', e)
    showToast('저장에 실패하였습니다.', 'error')
  } finally {
    saving.value = false
  }
}

// 데이터 조회
const fetchItem = async () => {
  loading.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spEstimates/byItId/${itId}`)
    const json: CCResult<SpEstimateDetailDTO> = await res.json()
    const estimate = json.data

    estimateId.value = estimate.id
    itName.value = estimate.itName

    // items → pcbItemList 변환
    pcbItemList.value = estimate.items.map(item => {
      const meta = typeof item.analysisMeta === 'string'
        ? JSON.parse(item.analysisMeta)
        : item.analysisMeta
      const price = typeof item.selectedPrice === 'string'
        ? JSON.parse(item.selectedPrice)
        : item.selectedPrice
      // pcbPart → parts 매핑 (서버에서 조회한 최신 데이터 우선)
      const parts = item.pcbPart
        ? { ...item.pcbPart, id: item.pcbPart.docId || item.pcbPartDocId }
        : meta.parts
      // parts.prices가 없고 selectedPrice가 있으면 fallback prices 생성
      if (parts && !parts.prices?.length && price) {
        parts.prices = [{
          pkg: price.pkg,
          moq: price.moq,
          stock: price.stock,
          sku: '',
          distributor: null,
          updatedDate: null,
          priceSteps: [{ breakQuantity: price.breakQuantity, unitPrice: price.unitPrice }],
        }]
      }
      return { ...meta, parts, selectedPrice: price || undefined } as PcbItem
    })
    pcbItemList.value.forEach(item => {
      if (item.checked === undefined) {
        item.checked = item.isPcb === true
      }
    })

    // 주문 요약 복원
    orderSummary.value.shippingFee = estimate.shippingFee ?? 30000
    orderSummary.value.managementFee = estimate.managementFee ?? 25000
    orderSummary.value.expectedDelivery = estimate.expectedDelivery ?? '2주'
    if (estimate.memo != null) orderSummary.value.memo = estimate.memo
    if (estimate.globalMarginRate != null) orderSummary.value.globalMarginRate = estimate.globalMarginRate

    nextTick(syncRowHeights)
  } catch (e) {
    console.error('Failed to fetch item:', e)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchItem()
})
</script>

<template>
  <div class="p-6">
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">{{ itName }}</h1>
      <div class="ml-auto flex items-center gap-2">
        <button
          @click="partnerQuoteOpen = true"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors
            border-teal-200 bg-teal-50 text-teal-600 hover:bg-teal-100
            dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-400 dark:hover:bg-teal-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
          </svg>
          협력사 견적요청
        </button>
        <button
          @click="openPartAdd"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors
            border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100
            dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
        >
          <svg class="inline w-3 h-3 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          부품 추가
        </button>
        <button
          v-if="hasOriginData"
          @click="showOriginPanel = !showOriginPanel; nextTick(syncRowHeights)"
          class="cursor-pointer rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          {{ showOriginPanel ? '원본 숨기기' : '원본 보기' }}
        </button>
        <!-- 뷰 전환 토글 -->
        <div class="inline-flex rounded-lg border border-gray-200 dark:border-gray-600 overflow-hidden">
          <button
            class="cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors"
            :class="viewMode === 'basic'
              ? 'bg-indigo-500 text-white'
              : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
            @click="viewMode = 'basic'"
          >기본</button>
          <button
            class="cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors border-l border-gray-200 dark:border-gray-600"
            :class="viewMode === 'detail'
              ? 'bg-indigo-500 text-white'
              : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
            @click="viewMode = 'detail'"
          >상세</button>
        </div>
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>

    <template v-else-if="pcbItemList.length > 0">
    <BomOrderPanel
      :pcb-item-count="pcbItemCount"
      :matched-count="matchedCount"
      :matched-percent="matchedPercent"
      :unmatched-count="unmatchedCount"
      :order-summary="orderSummary"
      :total-amount="totalAmount"
      :final-amount="finalAmount"
      :margin-summary="marginSummary"
      @update:shipping-fee="orderSummary.shippingFee = $event"
      @update:management-fee="orderSummary.managementFee = $event"
      @update:expected-delivery="orderSummary.expectedDelivery = $event"
      @update:memo="orderSummary.memo = $event"
      @update:global-margin-rate="orderSummary.globalMarginRate = $event"
      @save="handleSave"
    />

    <!-- 기본 뷰: 듀얼 패널 -->
    <div v-if="viewMode === 'basic'" :ref="(el: any) => { resizePanel.containerRef.value = el }" class="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900">
      <!-- 원본 데이터 패널 -->
      <BomOriginTable
        v-if="isOriginVisible"
        ref="originTableComp"
        :style="{ width: `${originWidthPercent}%` }"
        :pcb-item-list="pcbItemList"
        :origin-columns="originColumns"
        :expanded-rows="expandedRows"
        :set-row-ref="setOriginRowRef"
        :set-expand-ref="setOriginExpandRef"
        @toggle-row="toggleRow"
        @scroll="syncScroll('origin')"
      />

      <!-- 리사이즈 핸들 -->
      <div
        v-if="isOriginVisible"
        role="separator"
        aria-label="테이블 영역 크기 조절"
        class="bom-resize-handle"
        :class="{ 'is-dragging': isResizing }"
        @pointerdown="onDividerPointerDown"
      ></div>
      <!-- 드래그 중 iframe/embed 위에서 이벤트 유실 방지 오버레이 -->
      <div
        v-if="isResizing"
        class="fixed inset-0 z-50 cursor-col-resize"
      ></div>

      <!-- 매칭 결과 패널 -->
      <BomResultTable
        ref="resultTableComp"
        :style="{ width: isOriginVisible ? `${100 - originWidthPercent}%` : '100%' }"
        :pcb-item-list="pcbItemList"
        :expanded-rows="expandedRows"
        :selected-rows="selectedRows"
        :set-row-ref="setResultRowRef"
        :set-expand-ref="setResultExpandRef"
        @toggle-row="toggleRow"
        @toggle-select="toggleSelect"
        @toggle-select-all="toggleSelectAll"
        @open-part-swap="openPartSwap"
        @scroll="syncScroll('result')"
      />
    </div>

    <!-- 상세 뷰: 원본 패널(옵션) + 상세 테이블 -->
    <div v-else :ref="(el: any) => { resizePanel.containerRef.value = el }" class="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900">
      <!-- 원본 데이터 패널 -->
      <BomOriginTable
        v-if="isOriginVisible"
        ref="originTableComp"
        :style="{ width: `${originWidthPercent}%` }"
        :pcb-item-list="pcbItemList"
        :origin-columns="originColumns"
        :expanded-rows="new Set<number>()"
        :set-row-ref="() => {}"
        :set-expand-ref="() => {}"
        @toggle-row="() => {}"
        @scroll="() => {}"
      />

      <!-- 리사이즈 핸들 -->
      <div
        v-if="isOriginVisible"
        role="separator"
        aria-label="테이블 영역 크기 조절"
        class="bom-resize-handle"
        :class="{ 'is-dragging': isResizing }"
        @pointerdown="onDividerPointerDown"
      ></div>
      <div
        v-if="isResizing"
        class="fixed inset-0 z-50 cursor-col-resize"
      ></div>

      <!-- 상세 테이블 -->
      <BomDetailTable
        :style="{ width: isOriginVisible ? `${100 - originWidthPercent}%` : '100%' }"
        :pcb-item-list="pcbItemList"
        :selected-rows="selectedRows"
        :global-margin-rate="orderSummary.globalMarginRate"
        :deleted-count="deletedCount"
        @toggle-select="toggleSelect"
        @toggle-select-all="toggleSelectAll"
        @delete-row="deleteRow"
        @restore-all="restoreAll"
        @open-part-swap="openPartSwap"
      />
    </div>
    </template>

    <div v-else class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <PartSearchModal
      :is-open="partSearchOpen"
      :mode="partSearchMode"
      :current-item="partSwapTarget?.item ?? null"
      :search-server-url="searchServerUrl"
      @close="partSearchOpen = false"
      @select-item="handlePartSelected"
    />
    <PartnerQuoteModal
      :is-open="partnerQuoteOpen"
      :samplepcb-url="samplepcbUrl"
      :total-item-count="pcbItemCount"
      :selected-item-count="selectedRows.size"
      @close="partnerQuoteOpen = false"
      @submit="handlePartnerQuoteSubmit"
    />
    <ToastMessage />
  </div>
</template>
