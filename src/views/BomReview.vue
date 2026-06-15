<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { SpEstimateItemDTO, CCResult, OrderSummary, SpPartnerEstimateItemCreateDTO, SpEstimateDetailDTO, PartnerEstimateItemDetail, SelectedPrice } from '../types/bom'
import { useResizePanel } from '../composables/useResizePanel'
import { useScrollSync } from '../composables/useScrollSync'
import { getSalePrice, updateItemQty, getQuantityMultiplier, calculateMarginSummary } from '../services/priceService'
import { getCookie, setCookie } from '../services/cookieService'
import { authFetch } from '../services/fetchService'
import BomOriginTable from '../components/bom/BomOriginTable.vue'
import BomResultTable from '../components/bom/BomResultTable.vue'
import BomDetailTable from '../components/bom/BomDetailTable.vue'
import BomExpandedTable from '../components/bom/BomExpandedTable.vue'
import BomOrderPanel from '../components/bom/BomOrderPanel.vue'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import PartSearchModal from '../components/bom/PartSearchModal.vue'
import PartManualAddModal from '../components/bom/PartManualAddModal.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import PartRfqModal from '../components/bom/PartRfqModal.vue'
import QuoteComparisonPanel from '../components/rfq/QuoteComparisonPanel.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import type { SelectOption } from '../components/ui/SelectBox.vue'
import { useToast } from '../composables/useToast'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const itId = route.params.itId as string
const loading = ref(false)
const estimateId = ref<number | null>(null)
const itName = ref('')
const pcbItemList = ref<SpEstimateItemDTO[]>([])

// 상태
const status = ref('')
const statusOptions: SelectOption[] = [
  { value: '견적접수', label: '견적접수' },
  { value: '협력사 견적접수', label: '협력사 견적접수' },
  { value: '협력사 견적완료', label: '협력사 견적완료' },
]

// 고객 멤버 정보
const customerInfo = ref<{ mbName?: string; mbEmail?: string; mbTel?: string; mbHp?: string }>({})
const showOriginPanel = ref(getCookie('bom_show_origin') === 'true')
const viewMode = ref<'basic' | 'expanded' | 'detail'>((getCookie('bom_view_mode') as 'basic' | 'expanded' | 'detail') || 'detail')
const matchFilter = ref<'all' | 'matched' | 'unmatched'>((getCookie('bom_match_filter') as 'all' | 'matched' | 'unmatched') || 'all')

watch(showOriginPanel, (v) => setCookie('bom_show_origin', String(v)))
watch(viewMode, (v) => setCookie('bom_view_mode', v))
watch(matchFilter, (v) => setCookie('bom_match_filter', v))

const passesMatchFilter = (item: SpEstimateItemDTO): boolean => {
  if (matchFilter.value === 'all') return true
  if (!item.analysisMeta.isPcb) return true
  const isMatched = !!item.analysisMeta.parts
  return matchFilter.value === 'matched' ? isMatched : !isMatched
}

const filteredCount = computed(() =>
  pcbItemList.value.filter(item => !item.analysisMeta.deleted && passesMatchFilter(item)).length
)

// 주문 요약
const orderSummary = ref<OrderSummary>({
  quantity: 0,
  expectedDelivery: '2주',
  totalAmount: 0,
  shippingFee: 30000,
  managementFee: 25000,
  finalAmount: 0,
  setQuantity: undefined,
  spareQuantity: undefined,
})

// Analysis 카운트
const pcbItemCount = computed(() => pcbItemList.value.filter(i => i.analysisMeta.isPcb).length)
const matchedCount = computed(() => pcbItemList.value.filter(i => i.analysisMeta.isPcb && i.analysisMeta.parts).length)
const unmatchedCount = computed(() => pcbItemCount.value - matchedCount.value)
const matchedPercent = computed(() =>
  pcbItemCount.value > 0 ? Math.round((matchedCount.value / pcbItemCount.value) * 100) : 0
)

// 선택 상태 (analysisMeta.checked에서 파생)
const selectedRows = computed(() => {
  const set = new Set<number>()
  pcbItemList.value.forEach((item, idx) => {
    if (item.analysisMeta.checked && !item.analysisMeta.deleted) set.add(idx)
  })
  return set
})

const deletedCount = computed(() =>
  pcbItemList.value.filter(item => item.analysisMeta.deleted).length
)

const toggleSelect = (index: number) => {
  const item = pcbItemList.value[index]
  if (item) {
    item.analysisMeta.checked = !item.analysisMeta.checked
  }
}

const toggleSelectAll = () => {
  const pcbItems = pcbItemList.value.filter(item =>
    item.analysisMeta.isPcb === true && !item.analysisMeta.deleted && passesMatchFilter(item)
  )
  const allChecked = pcbItems.length > 0 && pcbItems.every(item => item.analysisMeta.checked)
  pcbItemList.value.forEach(item => {
    if (item.analysisMeta.isPcb === true && !item.analysisMeta.deleted && passesMatchFilter(item)) {
      item.analysisMeta.checked = !allChecked
    }
  })
}

// 협력사 견적요청용 선택 상태 (analysisMeta.rfqChecked에서 파생)
const rfqSelectedRows = computed(() => {
  const set = new Set<number>()
  pcbItemList.value.forEach((item, idx) => {
    if (item.analysisMeta.rfqChecked && !item.analysisMeta.deleted) set.add(idx)
  })
  return set
})

const toggleRfqSelect = (index: number) => {
  const item = pcbItemList.value[index]
  if (item) item.analysisMeta.rfqChecked = !item.analysisMeta.rfqChecked
}

const toggleRfqSelectAll = () => {
  const pcbItems = pcbItemList.value.filter(item =>
    item.analysisMeta.isPcb === true && !item.analysisMeta.deleted
    && !!item.analysisMeta.parts && passesMatchFilter(item)
  )
  const allChecked = pcbItems.length > 0 && pcbItems.every(item => item.analysisMeta.rfqChecked)
  pcbItemList.value.forEach(item => {
    if (item.analysisMeta.isPcb === true && !item.analysisMeta.deleted
        && !!item.analysisMeta.parts && passesMatchFilter(item)) {
      item.analysisMeta.rfqChecked = !allChecked
    }
  })
}

const deleteRow = (index: number) => {
  pcbItemList.value[index]!.analysisMeta.deleted = true
  pcbItemList.value[index]!.analysisMeta.checked = false
}

const restoreAll = () => {
  pcbItemList.value.forEach(item => { item.analysisMeta.deleted = false })
}

const deletingEstimate = ref(false)
const odReceiptPrice = ref<number | null>(null)
const deleteConfirmStage = ref<0 | 1 | 2>(0)

const isPaid = computed(() => (odReceiptPrice.value ?? 0) > 0)

const fetchPaymentInfo = async () => {
  try {
    const params = new URLSearchParams({ page: '1', size: '1', itId })
    const res = await authFetch(`${searchServerUrl}/api/spEstimates/_search?${params}`)
    const json = await res.json()
    const row = json?.data?.[0]
    odReceiptPrice.value = row?.odReceiptPrice ?? null
  } catch (e) {
    console.error('Failed to fetch payment info:', e)
    odReceiptPrice.value = null
  }
}

const deleteDialogTitle = computed(() =>
  deleteConfirmStage.value === 2 ? '결제건 포함 — 최종 확인' : '견적서 삭제',
)

const deleteDialogMessage = computed(() => {
  if (deleteConfirmStage.value === 2) {
    return '이 견적서는 결제 완료 상태입니다.\n결제 데이터까지 함께 영구 삭제되며, 환불/정산은 별도 처리해야 합니다.\n되돌릴 수 없습니다.'
  }
  return '이 견적서와 연관된 장바구니/주문/견적 데이터를 함께 삭제합니다.\n되돌릴 수 없습니다. 계속하시겠습니까?'
})

const deleteDialogConfirmLabel = computed(() =>
  deleteConfirmStage.value === 2 ? '강제 삭제' : '삭제',
)

const openDeleteEstimate = () => {
  if (deletingEstimate.value) return
  deleteConfirmStage.value = 1
}

const onDeleteDialogClose = () => {
  if (deletingEstimate.value) return
  deleteConfirmStage.value = 0
}

const onDeleteDialogConfirm = async () => {
  if (deleteConfirmStage.value === 1 && isPaid.value) {
    deleteConfirmStage.value = 2
    return
  }
  await executeDeleteEstimate()
}

const executeDeleteEstimate = async () => {
  deletingEstimate.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spItems/${encodeURIComponent(itId)}`, { method: 'DELETE' })
    const json: CCResult<unknown> = await res.json()
    if (json.result) {
      showToast('견적서를 삭제했습니다.', 'success')
      router.push({ name: 'BomReviewList' })
    } else {
      showToast(json.message || '삭제에 실패했습니다.', 'error')
      deleteConfirmStage.value = 0
    }
  } catch (e) {
    console.error('Failed to delete estimate:', e)
    showToast('삭제 처리 중 오류가 발생했습니다.', 'error')
    deleteConfirmStage.value = 0
  } finally {
    deletingEstimate.value = false
  }
}

// 부품 검색 모달
const partSearchOpen = ref(false)
const partSearchMode = ref<'add' | 'swap'>('add')
const partSwapTarget = ref<{ item: SpEstimateItemDTO; index: number } | null>(null)

const openPartAdd = () => {
  partSearchMode.value = 'add'
  partSwapTarget.value = null
  partSearchOpen.value = true
}

const openPartSwap = (item: SpEstimateItemDTO, index: number) => {
  partSearchMode.value = 'swap'
  partSwapTarget.value = { item, index }
  partSearchOpen.value = true
}

// 부품 수동 추가/교체 모달
const partManualAddOpen = ref(false)
const partManualMode = ref<'add' | 'swap'>('add')
const partManualSwapTarget = ref<{ item: SpEstimateItemDTO; index: number } | null>(null)

const openPartManualAdd = () => {
  partManualMode.value = partSearchMode.value
  partManualSwapTarget.value = partSwapTarget.value
  partSearchOpen.value = false
  partManualAddOpen.value = true
}

const handleManualPartAdded = (newItem: SpEstimateItemDTO) => {
  if (partManualMode.value === 'swap' && partManualSwapTarget.value) {
    const target = pcbItemList.value[partManualSwapTarget.value.index]
    if (target) {
      target.analysisMeta.parts = newItem.analysisMeta.parts
      target.analysisMeta.source = newItem.analysisMeta.source
      target.analysisMeta.partNumber = newItem.analysisMeta.partNumber
      target.analysisMeta.partNumberCandidate = newItem.analysisMeta.partNumberCandidate
      target.selectedPrice = newItem.selectedPrice
      target.pcbPartDocId = newItem.pcbPartDocId
    }
    showToast('수동 입력 부품으로 교체되었습니다.')
  } else {
    newItem.analysisMeta.rowIdx = pcbItemList.value.length
    pcbItemList.value.push(newItem)
    showToast('수동 입력 부품이 추가되었습니다.')
  }
  partManualSwapTarget.value = null
}

const handlePartSelected = (selectedItem: SpEstimateItemDTO) => {
  if (partSearchMode.value === 'add') {
    selectedItem.analysisMeta.rowIdx = pcbItemList.value.length
    pcbItemList.value.push(selectedItem)
    showToast('부품이 추가되었습니다.')
  } else if (partSwapTarget.value) {
    const target = pcbItemList.value[partSwapTarget.value.index]
    if (target) {
      target.analysisMeta.parts = selectedItem.analysisMeta.parts
      target.analysisMeta.source = selectedItem.analysisMeta.source
      target.analysisMeta.partNumber = selectedItem.analysisMeta.partNumber
      target.analysisMeta.partNumberCandidate = selectedItem.analysisMeta.partNumberCandidate
      target.selectedPrice = selectedItem.selectedPrice
      target.pcbPartDocId = selectedItem.pcbPartDocId
    }
    showToast('부품이 교체되었습니다.')
  }
  partSearchOpen.value = false
}

// 협력사 견적요청 모달
const partnerQuoteOpen = ref(false)

// 개별 부품 RFQ 모달
const partRfqOpen = ref(false)
const partRfqTarget = ref<SpEstimateItemDTO | null>(null)

const openPartRfq = (item: SpEstimateItemDTO, _index: number) => {
  if (!item.id) {
    showToast('견적을 먼저 저장해주세요.', 'error')
    return
  }
  partRfqTarget.value = item
  partRfqOpen.value = true
}

const handlePartnerQuoteSubmit = async (partners: { mb_no: string }[]) => {
  if (!estimateId.value) {
    showToast('견적을 먼저 저장해주세요.', 'error')
    return
  }
  try {
    const estimateItems = pcbItemList.value.filter(item => item.analysisMeta.isPcb && !item.analysisMeta.deleted && item.analysisMeta.rfqChecked && item.id)

    if (estimateItems.length === 0) {
      showToast('견적 항목이 없습니다. 저장 후 다시 시도해주세요.', 'error')
      return
    }

    const batchBody: SpPartnerEstimateItemCreateDTO[] = []
    for (const partner of partners) {
      for (const item of estimateItems) {
        batchBody.push({
          estimateItemId: item.id,
          mbNo: Number(partner.mb_no),
        })
      }
    }

    const response = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batchBody),
    })
    const result: CCResult<any> = await response.json()
    if (result.result) {
      estimateItems.forEach(item => { item.analysisMeta.rfqChecked = false })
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

// 저장
const saving = ref(false)

const { showToast } = useToast()

const handleSave = async (): Promise<boolean> => {
  if (saving.value) return false
  saving.value = true
  try {
    const items = pcbItemList.value.map(item => ({
      id: item.id,
      pcbPartDocId: item.analysisMeta.parts?.id || item.analysisMeta.parts?._id || '',
      qty: item.selectedPrice?.qty || item.analysisMeta.qty || 0,
      selectedPartnerEstimateItemId: item.selectedPartnerEstimateItemDetail?.id ?? null,
      analysisMeta: JSON.stringify(item.analysisMeta),
      selectedPrice: JSON.stringify(item.selectedPrice),
      itemMarginRate: item.itemMarginRate ?? null,
    }))

    const res = await authFetch(`${searchServerUrl}/api/spEstimates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId,
        itName: itName.value,
        itPrice: finalAmount.value,
        status: status.value || undefined,
        expectedDelivery: orderSummary.value.expectedDelivery,
        shippingFee: orderSummary.value.shippingFee,
        managementFee: orderSummary.value.managementFee,
        totalAmount: totalAmount.value,
        finalAmount: finalAmount.value,
        memo: orderSummary.value.memo,
        globalMarginRate: orderSummary.value.globalMarginRate,
        setQuantity: orderSummary.value.setQuantity,
        spareQuantity: orderSummary.value.spareQuantity,
        items,
      }),
    })

    const json: CCResult<SpEstimateDetailDTO> = await res.json()
    if (json.result) {
      estimateId.value = json.data.id
      // 저장 응답에서 item id 업데이트
      json.data.items.forEach((respItem, idx) => {
        if (pcbItemList.value[idx]) {
          pcbItemList.value[idx]!.id = respItem.id
        }
      })
      savedFinalAmount.value = finalAmount.value
      pcbItemList.value.forEach(item => {
        if (item.selectedPrice) {
          item.savedPrice = { ...item.selectedPrice }
        }
      })
      showToast('저장되었습니다.', 'success')
      return true
    } else {
      showToast('저장에 실패하였습니다.', 'error')
      return false
    }
  } catch (e) {
    console.error('Failed to save:', e)
    showToast('저장에 실패하였습니다.', 'error')
    return false
  } finally {
    saving.value = false
  }
}

// 상태 변경
const handleStatusChange = async (newStatus: string) => {
  if (!estimateId.value) {
    showToast('견적을 먼저 저장해주세요.', 'error')
    return
  }

  // 협력사 견적완료: 견적서 저장 + 상태 변경
  if (newStatus === '협력사 견적완료') {
    if (!confirm('견적서가 함께 저장됩니다. 진행하시겠습니까?')) return
    const saved = await handleSave()
    if (!saved) return
  }

  try {
    const res = await authFetch(`${searchServerUrl}/api/spEstimates/${estimateId.value}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
    const json: CCResult<any> = await res.json()
    if (json.result) {
      status.value = newStatus
      showToast('상태가 변경되었습니다.', 'success')
    } else {
      showToast('상태 변경에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to update status:', e)
    showToast('상태 변경에 실패하였습니다.', 'error')
  }
}

// 금액 계산 (판매가 기준: priceOverride > itemMarginRate > globalMarginRate > 원가)
// 수량(selectedPrice.qty)이 단일 진실 — 세트수량은 applySetQuantities가 수량 자체에 반영한다.
const totalAmount = computed(() =>
  pcbItemList.value
    .filter((_, idx) => selectedRows.value.has(idx))
    .filter(item => item.selectedPrice)
    .reduce((sum, item) => sum + getSalePrice(item, orderSummary.value.globalMarginRate) * item.selectedPrice!.qty, 0)
)

const finalAmount = computed(() =>
  totalAmount.value + orderSummary.value.shippingFee + orderSummary.value.managementFee
)

const marginSummary = computed(() =>
  calculateMarginSummary(pcbItemList.value, selectedRows.value, orderSummary.value.globalMarginRate)
)

// 세트/예비수량 변경 → 행 수량을 max(필요수량, MOQ)로 일괄 재설정(양방향 추종) + 가격구간 재계산.
// 필요수량 = BOM수량 × (세트+예비). MOQ 미만으로는 내리지 않는다(패키지 최소 주문 수량 유지).
// 협력사 확정 항목은 회신 수량 기준 견적이므로 수량을 건드리지 않는다(미달 시 행 표시로 재요청 유도).
// 저장된 문서 로드 시에는 호출하지 않는다 — 세트수량 재입력 또는 [수량 일괄 반영] 버튼으로만 반영.
const applySetQuantities = () => {
  let changed = 0
  pcbItemList.value.forEach(item => {
    if (!item.analysisMeta.isPcb || item.analysisMeta.deleted || !item.selectedPrice) return
    if (item.selectedPartnerEstimateItemDetail) return
    const needed = (item.analysisMeta.qty || 1) * getQuantityMultiplier(orderSummary.value.setQuantity, orderSummary.value.spareQuantity)
    const target = Math.max(needed, item.selectedPrice.moq || 1)
    if (item.selectedPrice.qty === target) return
    updateItemQty(item, target)
    if (item.selectedPrice.qty !== target) item.selectedPrice.qty = target // 가격구간 데이터 없는 항목
    changed++
  })
  if (changed > 0) showToast(`세트수량 반영: ${changed}개 항목 수량 재설정`, 'success')
}

// 세트 정보 대비 필요수량 미반영(미달) 항목 수 — 구버전 저장 문서 안내 배너용 (협력사 확정 항목 제외)
const setUnderNeededCount = computed(() => {
  const os = orderSummary.value
  if (os.setQuantity == null && os.spareQuantity == null) return 0
  return pcbItemList.value.filter(item =>
    item.analysisMeta.isPcb && !item.analysisMeta.deleted && item.selectedPrice &&
    !item.selectedPartnerEstimateItemDetail &&
    item.selectedPrice.qty < (item.analysisMeta.qty || 1) * getQuantityMultiplier(os.setQuantity, os.spareQuantity)
  ).length
})

const handleSetQuantityUpdate = (value?: number) => {
  orderSummary.value.setQuantity = value
  applySetQuantities()
}

const handleSpareQuantityUpdate = (value?: number) => {
  orderSummary.value.spareQuantity = value
  applySetQuantities()
}

const savedFinalAmount = ref<number | null>(null)
const hasUnsavedChanges = computed(() =>
  savedFinalAmount.value !== null && finalAmount.value !== savedFinalAmount.value
)

// 컴포넌트 refs
const originTableComp = ref<InstanceType<typeof BomOriginTable> | null>(null)
const resultTableComp = ref<InstanceType<typeof BomResultTable> | null>(null)
const expandedTableComp = ref<InstanceType<typeof BomExpandedTable> | null>(null)

// 리사이즈
const resizePanel = useResizePanel()
const { originWidthPercent, isResizing, onDividerPointerDown } = resizePanel

// 원본 데이터 상태
const hasOriginData = computed(() =>
  pcbItemList.value.some(item => (item.analysisMeta.originRowValues?.length || 0) > 0)
)
const isOriginVisible = computed(() => showOriginPanel.value && hasOriginData.value)

const originColumns = computed(() => {
  let max = 0
  for (const item of pcbItemList.value) {
    const len = item.analysisMeta.originRowValues?.length || 0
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

watch(expandedTableComp, (comp) => {
  resultScrollRef.value = comp?.scrollEl ?? null
}, { flush: 'post' })

// 데이터 조회
const fetchItem = async (silent = false) => {
  if (!silent) loading.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spEstimates/byItId/${itId}`)
    const json: CCResult<SpEstimateDetailDTO> = await res.json()
    const estimate = json.data

    estimateId.value = estimate.id
    itName.value = estimate.itName

    // items를 그대로 사용하되, analysisMeta가 string이면 파싱
    pcbItemList.value = estimate.items.map(item => {
      const meta = item.analysisMeta
      let price = item.selectedPrice

      // 협력사 선정 가격으로 교체
      const partnerDetail = item.selectedPartnerEstimateItemDetail
      if (partnerDetail?.selectedPrice) {
        price = partnerDetail.selectedPrice
        meta.partnerName = partnerDetail.partnerName
      }

      // analysisMeta.qty 복원 (vueline은 qty를 analysisMeta 밖에 저장하므로 여기서 보정)
      if (meta.qty == null && item.qty) {
        meta.qty = item.qty
      }

      // pcbPart → parts 매핑 (서버 API가 prices/priceSteps 포함하여 반환)
      if (item.pcbPart) {
        const parts = { ...item.pcbPart, id: item.pcbPart.docId || item.pcbPartDocId } as any
        // pcbPart.prices가 없으면 기존 analysisMeta.parts의 prices 보존
        if (!parts.prices?.length && meta.parts?.prices?.length) {
          parts.prices = meta.parts.prices
        }
        meta.parts = parts
      }

      return {
        id: item.id,
        pcbPartDocId: item.pcbPartDocId,
        pcbPart: item.pcbPart,
        qty: item.qty,
        analysisMeta: meta,
        selectedPrice: price || null,
        savedPrice: item.selectedPrice, // 서버에 마지막으로 저장된 원본 가격 (협력사 가격 미저장 여부 비교용, 서버에 전송하지 않음)
        itemMarginRate: item.itemMarginRate ?? null,
        selectedPartnerEstimateItemDetail: item.selectedPartnerEstimateItemDetail,
        writeDate: item.writeDate,
        modifyDate: item.modifyDate,
      } as SpEstimateItemDTO
    })

    pcbItemList.value.forEach(item => {
      if (item.analysisMeta.checked === undefined) {
        item.analysisMeta.checked = item.analysisMeta.isPcb === true
      }
      if (item.analysisMeta.rfqChecked === undefined) {
        item.analysisMeta.rfqChecked = false
      }
    })

    // 상태 복원
    status.value = estimate.status || ''

    // 고객 멤버 정보 복원
    customerInfo.value = {
      mbName: estimate.mbName,
      mbEmail: estimate.mbEmail,
      mbTel: estimate.mbTel,
      mbHp: estimate.mbHp,
    }

    // 주문 요약 복원
    orderSummary.value.shippingFee = estimate.shippingFee ?? 30000
    orderSummary.value.managementFee = estimate.managementFee ?? 25000
    orderSummary.value.expectedDelivery = estimate.expectedDelivery ?? '2주'
    if (estimate.memo != null) orderSummary.value.memo = estimate.memo
    if (estimate.globalMarginRate != null) orderSummary.value.globalMarginRate = estimate.globalMarginRate
    if (estimate.setQuantity != null) orderSummary.value.setQuantity = estimate.setQuantity
    if (estimate.spareQuantity != null) orderSummary.value.spareQuantity = estimate.spareQuantity

    nextTick(syncRowHeights)
  } catch (e) {
    console.error('Failed to fetch item:', e)
  } finally {
    loading.value = false
    await nextTick()
    savedFinalAmount.value = finalAmount.value
  }
}

// 견적 비교 탭
const showComparisonTab = computed(() => !!estimateId.value)
const activeTab = ref<'bom' | 'comparison'>(route.query.tab === 'comparison' ? 'comparison' : 'bom')

// 비교탭 전환 가드 — 비교탭은 서버 저장본을 조회하고, BOM 탭 복귀 시 재조회로 미저장 변경이 유실되므로
// 미저장 변경이 있으면 저장을 선행한 뒤 이동한다.
const comparisonSaveConfirmOpen = ref(false)
const comparisonSaving = ref(false)

const handleComparisonTabClick = () => {
  if (activeTab.value === 'comparison') return
  if (hasUnsavedChanges.value) {
    comparisonSaveConfirmOpen.value = true
    return
  }
  activeTab.value = 'comparison'
}

const confirmComparisonSave = async () => {
  comparisonSaving.value = true
  try {
    const ok = await handleSave()
    if (!ok) return
    comparisonSaveConfirmOpen.value = false
    activeTab.value = 'comparison'
  } finally {
    comparisonSaving.value = false
  }
}
const comparisonPanelRef = ref<InstanceType<typeof QuoteComparisonPanel> | null>(null)

const handleSaveWithComparison = async () => {
  if (activeTab.value === 'comparison' && comparisonPanelRef.value) {
    comparisonPanelRef.value.openSaveModal()
    return
  }
  await handleSave()
}

const onComparisonSaved = async (selectedStatus: string) => {
  if (selectedStatus === '협력사 견적완료') {
    await fetchItem(true)
    await handleSave()
    status.value = '협력사 견적완료'
  }
  showToast('저장되었습니다.', 'success')
}

const handleComparisonPartnerSelected = (payload: {
  estimateItemId: number
  partnerEstimateItemId: number
  selectedPrice: SelectedPrice | null
  partnerName: string
} | null) => {
  if (!payload) {
    pcbItemList.value.forEach(item => {
      if (item.savedPrice) clearPartnerFromItem(item)
    })
    return
  }

  const { estimateItemId, partnerEstimateItemId, selectedPrice, partnerName } = payload
  const item = pcbItemList.value.find(i => i.id === estimateItemId)
  if (!item || !selectedPrice) return

  item.selectedPrice = { ...selectedPrice, qty: item.selectedPrice?.qty ?? item.analysisMeta.qty ?? 0 }
  item.selectedPartnerEstimateItemDetail = {
    id: partnerEstimateItemId,
    estimateItemId,
    selectedPrice: { ...selectedPrice },
    partnerName,
  } as PartnerEstimateItemDetail
  item.analysisMeta.partnerName = partnerName
}

const clearPartnerFromItem = (item: SpEstimateItemDTO) => {
  if (item.savedPrice) {
    item.selectedPrice = { ...item.savedPrice }
  }
  item.selectedPartnerEstimateItemDetail = null
  item.analysisMeta.partnerName = null
}

// 협력사 해제 모달
const showPartnerReleaseModal = ref(false)
const partnerReleaseTarget = ref<SpEstimateItemDTO | null>(null)
const partnerReleaseMode = ref<'deselect' | 'delete'>('deselect')

const openPartnerReleaseModal = (item: SpEstimateItemDTO) => {
  partnerReleaseTarget.value = item
  partnerReleaseMode.value = 'deselect'
  showPartnerReleaseModal.value = true
}

const confirmPartnerRelease = async () => {
  const item = partnerReleaseTarget.value
  if (!item) return

  const detail = item.selectedPartnerEstimateItemDetail
  if (!detail || !item.id) return

  try {
    const url = partnerReleaseMode.value === 'delete'
      ? `${searchServerUrl}/api/spPartnerEstimates/_batch/delete`
      : `${searchServerUrl}/api/spEstimates/items/_batch/selectPartner`
    const payload = partnerReleaseMode.value === 'delete'
      ? [{ estimateItemId: item.id, mbNo: detail.mbNo }]
      : [{ estimateItemId: item.id, partnerEstimateItemId: null }]

    const res = await authFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (json.result) {
      clearPartnerFromItem(item)
      showPartnerReleaseModal.value = false
      showToast(partnerReleaseMode.value === 'delete' ? '협력사 견적이 삭제되었습니다.' : '협력사 선정이 해제되었습니다.', 'success')
    } else {
      showToast('처리에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to release partner:', e)
    showToast('처리에 실패하였습니다.', 'error')
  } finally {
    partnerReleaseTarget.value = null
  }
}

watch(activeTab, (tab) => {
  if (tab === 'bom') fetchItem(true)
})

onMounted(() => {
  fetchItem()
  fetchPaymentInfo()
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
      <span v-if="customerInfo.mbName" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
        <svg class="inline w-3 h-3 mr-0.5 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0" />
        </svg>
        {{ customerInfo.mbName }}
      </span>
      <SelectBox
        :options="statusOptions"
        :model-value="status"
        placeholder="상태 선택"
        show-empty-option
        empty-option-label="상태 없음"
        auto-width
        @update:model-value="handleStatusChange"
      />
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
            :class="viewMode === 'expanded'
              ? 'bg-indigo-500 text-white'
              : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
            @click="viewMode = 'expanded'"
          >확장</button>
          <button
            class="cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors border-l border-gray-200 dark:border-gray-600"
            :class="viewMode === 'detail'
              ? 'bg-indigo-500 text-white'
              : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
            @click="viewMode = 'detail'"
          >상세</button>
        </div>
        <button
          @click="openDeleteEstimate"
          :disabled="deletingEstimate"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors
            border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed
            dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
          </svg>
          {{ deletingEstimate ? '삭제 중...' : '견적서 삭제' }}
        </button>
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
      :customer-info="customerInfo"
      :has-unsaved-comparison="hasUnsavedChanges"
      :match-filter="matchFilter"
      @update:shipping-fee="orderSummary.shippingFee = $event"
      @update:management-fee="orderSummary.managementFee = $event"
      @update:expected-delivery="orderSummary.expectedDelivery = $event"
      @update:memo="orderSummary.memo = $event"
      @update:global-margin-rate="orderSummary.globalMarginRate = $event"
      @update:set-quantity="handleSetQuantityUpdate"
      @update:spare-quantity="handleSpareQuantityUpdate"
      @update:match-filter="matchFilter = $event"
      @save="handleSaveWithComparison"
    />

    <!-- 세트수량 미반영(구버전 저장 문서) 안내 배너 -->
    <div
      v-if="setUnderNeededCount > 0"
      class="flex items-center gap-3 px-4 py-2 mt-4 rounded-lg text-[13px]
        bg-indigo-50 border border-indigo-200 text-indigo-700
        dark:bg-indigo-500/[0.08] dark:border-indigo-500/20 dark:text-indigo-300"
    >
      <svg class="w-4 h-4 shrink-0 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
      </svg>
      <span>
        세트수량 {{ orderSummary.setQuantity ?? 1 }}{{ (orderSummary.spareQuantity ?? 0) > 0 ? ` + 예비 ${orderSummary.spareQuantity}` : '' }} 기준
        필요수량이 반영되지 않은 항목 <b>{{ setUnderNeededCount }}건</b>
      </span>
      <button
        class="ml-auto text-xs px-2.5 py-1 rounded border transition-colors cursor-pointer whitespace-nowrap
          bg-white border-indigo-300 text-indigo-600 hover:bg-indigo-50
          dark:bg-transparent dark:border-indigo-500/40 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
        @click="applySetQuantities"
      >
        수량 일괄 반영
      </button>
    </div>

    <!-- 탭 -->
    <div v-if="showComparisonTab" class="flex gap-1 my-4">
      <div class="inline-flex rounded-lg border border-gray-200 dark:border-gray-600 overflow-hidden">
        <button
          class="cursor-pointer px-4 py-1.5 text-xs font-medium transition-colors"
          :class="activeTab === 'bom'
            ? 'bg-indigo-500 text-white'
            : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
          @click="activeTab = 'bom'"
        >BOM 검토</button>
        <button
          class="cursor-pointer px-4 py-1.5 text-xs font-medium transition-colors border-l border-gray-200 dark:border-gray-600"
          :class="activeTab === 'comparison'
            ? 'bg-indigo-500 text-white'
            : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
          @click="handleComparisonTabClick"
        >견적 비교</button>
      </div>
    </div>

    <!-- 견적 비교 탭 -->
    <QuoteComparisonPanel
      v-if="showComparisonTab && activeTab === 'comparison'"
      ref="comparisonPanelRef"
      :estimate-doc-id="String(estimateId)"
      :search-server-url="searchServerUrl"
      @saved="onComparisonSaved"
      @partner-selected="handleComparisonPartnerSelected"
    />

    <!-- BOM 검토 탭 (기존 뷰) -->
    <template v-if="!showComparisonTab || activeTab === 'bom'">
    <!-- 필터 결과 빈 상태 안내 -->
    <div
      v-if="filteredCount === 0 && matchFilter !== 'all'"
      class="rounded-lg border border-dashed border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-10 text-center"
    >
      <p class="text-sm text-gray-500 dark:text-gray-400">
        {{ matchFilter === 'matched' ? '매칭된' : '미매칭' }} 항목이 없습니다.
      </p>
      <button
        class="mt-3 text-xs text-indigo-600 hover:text-indigo-700 underline cursor-pointer dark:text-indigo-400 dark:hover:text-indigo-300"
        @click="matchFilter = 'all'"
      >
        전체 보기
      </button>
    </div>
    <template v-else>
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
        :match-filter="matchFilter"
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
        :rfq-selected-rows="rfqSelectedRows"
        :set-row-ref="setResultRowRef"
        :set-expand-ref="setResultExpandRef"
        :match-filter="matchFilter"
        @toggle-row="toggleRow"
        @toggle-select="toggleSelect"
        @toggle-select-all="toggleSelectAll"
        @toggle-rfq-select="toggleRfqSelect"
        @toggle-rfq-select-all="toggleRfqSelectAll"
        @open-part-swap="openPartSwap"
        @open-part-rfq="openPartRfq"
        @scroll="syncScroll('result')"
      />
    </div>

    <!-- 확장 뷰: 원본 패널(옵션) + 확장 테이블 -->
    <div v-else-if="viewMode === 'expanded'" :ref="(el: any) => { resizePanel.containerRef.value = el }" class="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900">
      <!-- 원본 데이터 패널 -->
      <BomOriginTable
        v-if="isOriginVisible"
        ref="originTableComp"
        :style="{ width: `${originWidthPercent}%` }"
        :pcb-item-list="pcbItemList"
        :origin-columns="originColumns"
        :expanded-rows="new Set<number>()"
        :set-row-ref="setOriginRowRef"
        :set-expand-ref="() => {}"
        :match-filter="matchFilter"
        @toggle-row="() => {}"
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
      <div
        v-if="isResizing"
        class="fixed inset-0 z-50 cursor-col-resize"
      ></div>

      <!-- 확장 테이블 -->
      <BomExpandedTable
        ref="expandedTableComp"
        :style="{ width: isOriginVisible ? `${100 - originWidthPercent}%` : '100%' }"
        :pcb-item-list="pcbItemList"
        :selected-rows="selectedRows"
        :rfq-selected-rows="rfqSelectedRows"
        :deleted-count="deletedCount"
        :set-row-ref="setResultRowRef"
        :match-filter="matchFilter"
        @toggle-select="toggleSelect"
        @toggle-select-all="toggleSelectAll"
        @toggle-rfq-select="toggleRfqSelect"
        @toggle-rfq-select-all="toggleRfqSelectAll"
        @delete-row="deleteRow"
        @restore-all="restoreAll"
        @open-part-swap="openPartSwap"
        @open-part-rfq="openPartRfq"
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
        :match-filter="matchFilter"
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
        :rfq-selected-rows="rfqSelectedRows"
        :global-margin-rate="orderSummary.globalMarginRate"
        :set-quantity="orderSummary.setQuantity"
        :spare-quantity="orderSummary.spareQuantity"
        :deleted-count="deletedCount"
        :match-filter="matchFilter"
        @toggle-select="toggleSelect"
        @toggle-select-all="toggleSelectAll"
        @toggle-rfq-select="toggleRfqSelect"
        @toggle-rfq-select-all="toggleRfqSelectAll"
        @delete-row="deleteRow"
        @restore-all="restoreAll"
        @open-part-swap="openPartSwap"
        @open-part-rfq="openPartRfq"
        @request-partner-release="openPartnerReleaseModal"
      />
    </div>
    </template>
    </template>
    </template>

    <div v-else class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <PartSearchModal
      :is-open="partSearchOpen"
      :mode="partSearchMode"
      :current-item="partSwapTarget?.item ?? null"
      :search-server-url="searchServerUrl"
      @close="partSearchOpen = false"
      @select-item="handlePartSelected"
      @manual-add="openPartManualAdd"
    />
    <PartManualAddModal
      :is-open="partManualAddOpen"
      :mode="partManualMode"
      :current-item="partManualSwapTarget?.item ?? null"
      :search-server-url="searchServerUrl"
      @close="partManualAddOpen = false; partManualSwapTarget = null"
      @select-item="handleManualPartAdded"
    />
    <PartnerQuoteModal
      :is-open="partnerQuoteOpen"
      :samplepcb-url="samplepcbUrl"
      :total-item-count="pcbItemCount"
      :selected-item-count="rfqSelectedRows.size"
      include-master-dealers
      @close="partnerQuoteOpen = false"
      @submit="handlePartnerQuoteSubmit"
    />
    <PartRfqModal
      :is-open="partRfqOpen"
      :item="partRfqTarget"
      :samplepcb-url="samplepcbUrl"
      :search-server-url="searchServerUrl"
      @close="partRfqOpen = false; partRfqTarget = null"
    />
    <ToastMessage />

    <ConfirmDialog
      :is-open="deleteConfirmStage > 0"
      :title="deleteDialogTitle"
      :message="deleteDialogMessage"
      :confirm-label="deleteDialogConfirmLabel"
      variant="danger"
      :submitting="deletingEstimate"
      @close="onDeleteDialogClose"
      @confirm="onDeleteDialogConfirm"
    />

    <!-- 비교탭 이동 전 저장 확인 -->
    <ConfirmDialog
      :is-open="comparisonSaveConfirmOpen"
      title="저장 후 이동"
      message="저장하지 않은 변경이 있습니다. 견적서를 저장한 뒤 견적 비교 탭으로 이동합니다."
      confirm-label="저장 후 이동"
      :submitting="comparisonSaving"
      @close="comparisonSaveConfirmOpen = false"
      @confirm="confirmComparisonSave"
    />

    <!-- 협력사 해제 모달 -->
    <div
      v-if="showPartnerReleaseModal"
      class="fixed inset-0 z-50 flex items-center justify-center"
      style="background: rgba(0, 0, 0, 0.6)"
      @click.self="showPartnerReleaseModal = false"
    >
      <div class="flex flex-col rounded-xl shadow-2xl bg-white dark:bg-[#1a1d23]" style="width: 460px; max-width: 90vw">
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <h3 class="text-base font-bold text-gray-900 dark:text-white">협력사 선정 해제</h3>
          <button
            @click="showPartnerReleaseModal = false"
            class="rounded-lg p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer dark:hover:text-gray-300 dark:hover:bg-gray-700"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div class="px-6 py-5">
          <p class="text-sm text-gray-700 dark:text-gray-300 mb-4">
            협력사가 선정된 항목입니다. 수정하려면 협력사 선정을 해제해야 합니다.
          </p>
          <div class="space-y-3">
            <label
              v-for="option in [
                { value: 'deselect', label: '선정 해제', desc: '협력사 견적 데이터는 유지하고 선정만 해제합니다.' },
                { value: 'delete', label: '견적 삭제', desc: '협력사 견적 데이터를 삭제합니다.' },
              ]"
              :key="option.value"
              class="flex items-center gap-3 rounded-lg border px-4 py-3 cursor-pointer transition-colors"
              :class="partnerReleaseMode === option.value
                ? 'border-indigo-200 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-900/20'
                : 'border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800'"
            >
              <span
                class="inline-flex items-center justify-center w-5 h-5 rounded-full border-2 transition-colors"
                :class="partnerReleaseMode === option.value
                  ? 'border-indigo-600 bg-indigo-600 dark:border-indigo-400 dark:bg-indigo-400'
                  : 'border-gray-300 dark:border-gray-500'"
              >
                <span v-if="partnerReleaseMode === option.value" class="w-2 h-2 rounded-full bg-white"></span>
              </span>
              <input type="radio" v-model="partnerReleaseMode" :value="option.value" class="sr-only" />
              <div>
                <span class="text-sm font-medium text-gray-900 dark:text-white">{{ option.label }}</span>
                <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{{ option.desc }}</p>
              </div>
            </label>
          </div>
        </div>
        <div class="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
          <button
            @click="showPartnerReleaseModal = false"
            class="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
          >
            취소
          </button>
          <button
            @click="confirmPartnerRelease"
            class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
