<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { SpEstimateItemDTO, CCResult, OrderSummary, SpPartnerEstimateItemCreateDTO, SpEstimateDetailDTO, PartnerEstimateItemDetail, SelectedPrice } from '../types/bom'
import { useResizePanel } from '../composables/useResizePanel'
import { useScrollSync } from '../composables/useScrollSync'
import { getCostPrice, getCustomerUnitPrice } from '../services/priceService'
import { getCookie, setCookie } from '../services/cookieService'
import { authFetch } from '../services/fetchService'
import BomOriginTable from '../components/bom/BomOriginTable.vue'
import BomResultTable from '../components/bom/BomResultTable.vue'
import BomDetailTable from '../components/bom/BomDetailTable.vue'
import BomExpandedTable from '../components/bom/BomExpandedTable.vue'
import BomOrderPanel from '../components/bom/BomOrderPanel.vue'
import ToastMessage from '../components/ui/ToastMessage.vue'
import PartSearchModal from '../components/bom/PartSearchModal.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import PartRfqModal from '../components/bom/PartRfqModal.vue'
import PurchaseOrderConfirmModal from '../components/bom/PurchaseOrderConfirmModal.vue'
import type { PurchaseOrderGroup, PurchaseOrderGroupSubmit } from '../components/bom/PurchaseOrderConfirmModal.vue'
import ExternalPreviewModal from '../components/bom/ExternalPreviewModal.vue'
import QuoteComparisonPanel from '../components/rfq/QuoteComparisonPanel.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import type { SelectOption } from '../components/ui/SelectBox.vue'
import { useToast } from '../composables/useToast'
import { uploadBomFile, type BomUploadFileInfo } from '../services/uploadService'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const itId = route.params.itId as string
const loading = ref(false)
const estimateId = ref<number | null>(null)
const itName = ref('')
const ordered = ref(false)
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
const showOriginPanel = ref(getCookie('bom_show_origin') !== 'false')
const viewMode = ref<'basic' | 'expanded' | 'detail'>((getCookie('bom_view_mode') as 'basic' | 'expanded' | 'detail') || 'detail')

watch(showOriginPanel, (v) => setCookie('bom_show_origin', String(v)))
watch(viewMode, (v) => setCookie('bom_view_mode', v))

// 주문 요약
const orderSummary = ref<OrderSummary>({
  quantity: 0,
  expectedDelivery: '2주',
  totalAmount: 0,
  shippingFee: 0,
  managementFee: 0,
  finalAmount: 0,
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
  const pcbItems = pcbItemList.value.filter(item => item.analysisMeta.isPcb === true && !item.analysisMeta.deleted)
  const allChecked = pcbItems.every(item => item.analysisMeta.checked)
  pcbItemList.value.forEach(item => {
    if (item.analysisMeta.isPcb === true && !item.analysisMeta.deleted) {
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
  const pcbItems = pcbItemList.value.filter(item => item.analysisMeta.isPcb === true && !item.analysisMeta.deleted)
  const allChecked = pcbItems.every(item => item.analysisMeta.rfqChecked)
  pcbItemList.value.forEach(item => {
    if (item.analysisMeta.isPcb === true && !item.analysisMeta.deleted) {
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

// 발주
const orderConfirmOpen = ref(false)
const orderSubmitting = ref(false)
const pendingOrderGroups = ref<PurchaseOrderGroup[]>([])
const pendingOrderItems = ref<SpEstimateItemDTO[]>([])
// 외부 공급사(Mouser 6253 / DigiKey 6035) 발주: POD 생성 후 미리보기→담기 모달(공급사별 이전/다음 탐색)
const EXTERNAL_SUPPLIER_MB_NOS = new Set([6253, 6035])
const externalModalOpen = ref(false)
const externalPodId = ref<number | null>(null)
const externalPartnerName = ref('')
// 비파괴 스텝 배열 + 현재 인덱스(이전/다음으로 이동, 담기 후에도 유지되어 재담기 가능)
const externalSteps = ref<Array<{ id: number; mbNo: number; partnerName?: string }>>([])
const externalStepIndex = ref(0)

const fetchPartnerCompanyMap = async (): Promise<Map<number, string>> => {
  const map = new Map<number, string>()
  try {
    const response = await fetch(`${samplepcbUrl}/api/partner?w=rpl`, {
      method: 'GET',
      credentials: 'include',
    })
    const json = await response.json()
    if (json.result && Array.isArray(json.data)) {
      for (const p of json.data) {
        const mbNo = Number(p.mb_no)
        if (!Number.isFinite(mbNo)) continue
        if (p.mb_2) map.set(mbNo, String(p.mb_2))
      }
    }
  } catch (e) {
    console.error('협력사 회사명 로딩 실패:', e)
  }
  return map
}

const handlePurchaseOrder = async () => {
  // 발주 기준: orderPartnerEstimateItemDetail 있으면 그걸로 (effectiveItems가 발주 트랙 반영)
  const targetItems = effectiveItems.value.filter(
    item => item.analysisMeta.isPcb && !item.analysisMeta.deleted && item.selectedPartnerEstimateItemDetail?.mbNo
  )

  if (targetItems.length === 0) {
    showToast('협력사가 선정된 항목이 없습니다.', 'error')
    return
  }

  if (!estimateId.value) {
    showToast('견적을 먼저 저장해주세요.', 'error')
    return
  }

  const companyMap = await fetchPartnerCompanyMap()

  // (estimateDocumentId, mbNo) 단위로 그룹핑
  const groupMap = new Map<string, PurchaseOrderGroup>()
  for (const item of targetItems) {
    const mbNo = item.selectedPartnerEstimateItemDetail!.mbNo
    const fallbackName = item.selectedPartnerEstimateItemDetail!.partnerName || ''
    const partnerName = companyMap.get(mbNo) || fallbackName
    const key = `${estimateId.value}_${mbNo}`
    const existing = groupMap.get(key)
    if (existing) {
      existing.itemCount += 1
    } else {
      groupMap.set(key, {
        estimateDocumentId: estimateId.value,
        mbNo,
        partnerName,
        itemCount: 1,
        isExternal: EXTERNAL_SUPPLIER_MB_NOS.has(mbNo),
      })
    }
  }

  pendingOrderGroups.value = Array.from(groupMap.values())
  pendingOrderItems.value = targetItems
  orderConfirmOpen.value = true
}

const handleOrderConfirmSubmit = async (groupSubmits: PurchaseOrderGroupSubmit[]) => {
  if (orderSubmitting.value) return
  orderSubmitting.value = true

  try {
    const targetItems = pendingOrderItems.value
    const batchBody = targetItems.map(item => ({
      estimateItemId: item.id,
      mbNo: item.selectedPartnerEstimateItemDetail!.mbNo,
      selectedPrice: item.selectedPrice ? JSON.stringify(item.selectedPrice) : undefined,
    }))

    // 그룹별 첨부파일 업로드 + 결제정보/파일 페이로드 분리 조립
    const paymentsPayload: Array<{
      estimateDocumentId: number
      mbNo: number
      paymentTerms?: string
      remittedAt?: string
    }> = []
    const filesPayload: Array<{
      estimateDocumentId: number
      mbNo: number
      files: BomUploadFileInfo[]
    }> = []

    const nowIso = new Date().toISOString()

    for (const g of groupSubmits) {
      // 결제정보: paymentTerms 또는 송금완료가 있을 때만 전송
      if (g.paymentTerms || g.remitted) {
        paymentsPayload.push({
          estimateDocumentId: g.estimateDocumentId,
          mbNo: g.mbNo,
          paymentTerms: g.paymentTerms || undefined,
          remittedAt: g.remitted ? nowIso : undefined,
        })
      }

      // 첨부파일: 파일이 있을 때만 업로드 후 전송
      if (g.file) {
        const uploadRes = await uploadBomFile(g.file)
        if (!uploadRes.result || !uploadRes.data?.length) {
          showToast('첨부파일 업로드에 실패하였습니다.', 'error')
          return
        }
        filesPayload.push({
          estimateDocumentId: g.estimateDocumentId,
          mbNo: g.mbNo,
          files: uploadRes.data,
        })
      }
    }

    const body: {
      items: typeof batchBody
      payments?: typeof paymentsPayload
      files?: typeof filesPayload
    } = { items: batchBody }
    if (paymentsPayload.length > 0) body.payments = paymentsPayload
    if (filesPayload.length > 0) body.files = filesPayload

    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json: CCResult<any> = await res.json()
    if (json.result) {
      showToast(`${targetItems.length}건 발주서가 생성되었습니다.`, 'success')
      orderConfirmOpen.value = false
      // 외부 공급사(Mouser/DigiKey) 협력사 발주가 포함되면 미리보기→실주문 모달 순차 진입
      if (pendingOrderGroups.value.some(g => EXTERNAL_SUPPLIER_MB_NOS.has(g.mbNo))) {
        await openExternalPreviews()
      }
    } else {
      showToast('발주서 생성에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to create purchase orders:', e)
    showToast('발주서 생성에 실패하였습니다.', 'error')
  } finally {
    orderSubmitting.value = false
  }
}

// 발주 후 외부공급사(Mouser/DigiKey) POD 들을 byItId 로 찾아 담기 모달을 연다(이전/다음 탐색).
async function openExternalPreviews() {
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/byItId/${itId}`)
    const json = await res.json()
    const pods: Array<{ id: number; mbNo: number; partnerName?: string }> = json?.data || []
    externalSteps.value = pods.filter(p => EXTERNAL_SUPPLIER_MB_NOS.has(p.mbNo))
    if (externalSteps.value.length) {
      showExternalStep(0)
      externalModalOpen.value = true
    }
  } catch (e) {
    console.error('외부공급사 미리보기 진입 실패:', e)
  }
}

function supplierName(mbNo: number): string {
  if (mbNo === 6253) return 'Mouser'
  if (mbNo === 6035) return 'DigiKey'
  return '외부공급사'
}

// 특정 스텝(공급사 POD)을 모달에 표시한다.
function showExternalStep(i: number) {
  const step = externalSteps.value[i]
  if (!step) return
  externalStepIndex.value = i
  externalPodId.value = step.id
  externalPartnerName.value = step.partnerName || supplierName(step.mbNo)
}

function handleExternalPrev() {
  if (externalStepIndex.value > 0) showExternalStep(externalStepIndex.value - 1)
}

function handleExternalNext() {
  if (externalStepIndex.value < externalSteps.value.length - 1) showExternalStep(externalStepIndex.value + 1)
}

// 담기 완료: 안내만(모달은 유지 → 재담기/이전·다음 이동 가능).
function handleExternalSubmitted(ref: string) {
  const name = externalPartnerName.value
  if (ref.startsWith('http')) {
    // DigiKey: single-use URL 새 탭
    showToast(`${name} 리스트 페이지가 새 탭에서 열렸습니다. 로그인 후 담기를 완료하세요.`, 'success')
  } else if (ref) {
    // Mouser: 우리 계정 카트에 담김(CartKey). 새 탭의 mouser.com 에서 완료.
    showToast(`${name} 카트에 담겼습니다. 새 탭의 mouser.com 에 SamplePCB 계정으로 로그인해 카트에서 주문을 완료하세요. (CartKey: ${ref})`, 'success')
  } else {
    showToast(`${name} 처리 완료`, 'success')
  }
}

// 닫기: 전체 담기 흐름 종료.
function handleExternalClosed() {
  externalModalOpen.value = false
  externalSteps.value = []
  externalStepIndex.value = 0
}

// 저장
const saving = ref(false)

const { showToast } = useToast()

const handleSave = async (): Promise<boolean> => {
  if (saving.value) return false
  saving.value = true
  try {
    const items = pcbItemList.value.map(item => {
      // 레거시 필드는 원본 그대로 전송 (오염 방지)
      const base = {
        id: item.id,
        pcbPartDocId: item.analysisMeta.parts?.id || item.analysisMeta.parts?._id || '',
        qty: item.selectedPrice?.qty || item.analysisMeta.qty || 0,
        selectedPartnerEstimateItemId: item.selectedPartnerEstimateItemDetail?.id ?? null,
        analysisMeta: JSON.stringify(item.analysisMeta),
        selectedPrice: JSON.stringify(item.selectedPrice),
        itemMarginRate: item.itemMarginRate ?? null,
      }
      // 발주 트랙이 있으면 order 키를 추가로 전송 (레거시 슬롯엔 넣지 않음)
      // 저장 키는 레거시(selectedPartnerEstimateItemId) 미러링 → orderSelectedPartnerEstimateItemId
      if (item.orderPartnerEstimateItemId != null) {
        return {
          ...base,
          orderSelectedPartnerEstimateItemId: item.orderPartnerEstimateItemId,
          orderSelectedPrice: item.orderSelectedPrice ? JSON.stringify(item.orderSelectedPrice) : null,
        }
      }
      return base
    })

    const res = await authFetch(`${searchServerUrl}/api/spEstimates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId: itId,
        itName: itName.value,
        itPrice: finalAmount.value,
        status: status.value || undefined,
        expectedDelivery: orderSummary.value.expectedDelivery,
        totalAmount: totalAmount.value,
        finalAmount: finalAmount.value,
        memo: orderSummary.value.memo,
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

// 발주 트랙 게이트: orderPartnerEstimateItemId가 있으면 발주(order) 필드 기준
const isOrderTrackItem = (item: SpEstimateItemDTO): boolean => item.orderPartnerEstimateItemId != null

// 표시/합계/발주생성용 파생 리스트 — pcbItemList(레거시 원본)는 그대로 두고 발주 트랙만 반영.
// 레거시 아이템은 원본 객체를 그대로 반환(편집 정상), 발주 아이템만 얕은 복제로 order 값 적용(읽기 전용).
const effectiveItems = computed<SpEstimateItemDTO[]>(() =>
  pcbItemList.value.map(item => {
    if (!isOrderTrackItem(item)) return item
    const op = item.orderSelectedPrice
    return {
      ...item,
      selectedPrice: op ?? item.selectedPrice,
      savedPrice: op ?? item.savedPrice,
      // confirmedPrice는 덮어쓰지 않음 → 참고단가/고객단가/주문단가 합계는 확정값(legacy)으로 고정
      selectedPartnerEstimateItemDetail: item.orderPartnerEstimateItemDetail ?? item.selectedPartnerEstimateItemDetail,
    }
  })
)

// 금액 계산 (원가 기준)
const totalAmount = computed(() =>
  Math.round(
    effectiveItems.value
      .filter((_, idx) => selectedRows.value.has(idx))
      .filter(item => item.selectedPrice)
      .reduce((sum, item) => {
        const cost = getCostPrice(item)
        const qty = item.selectedPrice!.qty
        return sum + cost * qty
      }, 0)
  )
)

const finalAmount = computed(() => totalAmount.value)

// 주문단가 합계 (고객단가: priceOverride > itemMarginRate > globalMarginRate > 참고단가)
const orderSaleTotal = computed(() =>
  Math.round(
    effectiveItems.value
      .filter((_, idx) => selectedRows.value.has(idx))
      .filter(item => item.confirmedPrice && item.confirmedPrice.unitPrice > 0)
      .reduce((sum, item) => {
        const salePrice = getCustomerUnitPrice(item, orderSummary.value.globalMarginRate)
        return sum + salePrice * item.confirmedPrice!.qty
      }, 0)
  )
)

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
    ordered.value = estimate.ordered ?? false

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

      // pcbPart → parts 매핑 (서버에서 조회한 최신 데이터 우선)
      if (item.pcbPart) {
        const parts = { ...item.pcbPart, id: item.pcbPart.docId || item.pcbPartDocId } as any
        // 기존 analysisMeta.parts의 prices 보존
        if (!parts.prices?.length && meta.parts?.prices?.length) {
          parts.prices = meta.parts.prices
        }
        // prices가 없고 selectedPrice가 있으면 fallback prices 생성
        if (!parts.prices?.length && price) {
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
        meta.parts = parts
      }

      return {
        id: item.id,
        pcbPartDocId: item.pcbPartDocId,
        pcbPart: item.pcbPart,
        qty: item.qty,
        analysisMeta: meta,
        selectedPrice: price || null,
        savedPrice: item.selectedPrice,
        itemMarginRate: item.itemMarginRate ?? null,
        confirmedPrice: item.confirmedPrice || null,
        selectedPartnerEstimateItemDetail: item.selectedPartnerEstimateItemDetail,
        // 발주 트랙은 원본 그대로 보존 (레거시 슬롯은 덮어쓰지 않음)
        orderPartnerEstimateItemId: item.orderPartnerEstimateItemId ?? null,
        orderSelectedPrice: item.orderSelectedPrice || null,
        orderPartnerEstimateItemDetail: item.orderPartnerEstimateItemDetail || null,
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
    orderSummary.value.expectedDelivery = estimate.expectedDelivery ?? '2주'
    if (estimate.memo != null) orderSummary.value.memo = estimate.memo
    if (estimate.globalMarginRate != null) orderSummary.value.globalMarginRate = estimate.globalMarginRate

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
  // 패널 저장(선정 내역만 저장 포함)으로 현재 선정이 반영되었으므로 기준값 갱신 → "저장 전" 해제
  savedFinalAmount.value = finalAmount.value
  showToast('저장되었습니다.', 'success')
}

const handleComparisonPartnerSelected = (payload: {
  estimateItemId: number
  partnerEstimateItemId: number
  selectedPrice: SelectedPrice | null
  partnerName: string
} | null) => {
  if (!payload) {
    // 발주 선정 해제 → order 트랙만 클리어 (레거시 보존, effectiveItems가 레거시 표시로 복귀)
    pcbItemList.value.forEach(item => {
      item.orderPartnerEstimateItemId = null
      item.orderSelectedPrice = null
      item.orderPartnerEstimateItemDetail = null
    })
    return
  }

  const { estimateItemId, partnerEstimateItemId, selectedPrice, partnerName } = payload
  const item = pcbItemList.value.find(i => i.id === estimateItemId)
  if (!item || !selectedPrice) return

  // 레거시 슬롯은 건드리지 않고 order 트랙에 기록 (effectiveItems가 합계/표시에 라이브 반영)
  const qty = item.orderSelectedPrice?.qty ?? item.selectedPrice?.qty ?? item.analysisMeta.qty ?? 0
  item.orderPartnerEstimateItemId = partnerEstimateItemId
  item.orderSelectedPrice = { ...selectedPrice, qty }
  item.orderPartnerEstimateItemDetail = {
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
})
</script>

<template>
  <div class="p-6">
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.push({ name: 'ShopOrderList' })"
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
          @click="handlePurchaseOrder"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors
            border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100
            dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-400 dark:hover:bg-blue-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
          </svg>
          발주
        </button>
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
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>

    <template v-else-if="pcbItemList.length > 0">
    <BomOrderPanel
      mode="purchase"
      :pcb-item-count="pcbItemCount"
      :matched-count="matchedCount"
      :matched-percent="matchedPercent"
      :unmatched-count="unmatchedCount"
      :order-summary="orderSummary"
      :total-amount="totalAmount"
      :final-amount="finalAmount"
      :order-sale-total="orderSaleTotal"
      :customer-info="customerInfo"
      :has-unsaved-comparison="hasUnsavedChanges"
      @update:expected-delivery="orderSummary.expectedDelivery = $event"
      @update:memo="orderSummary.memo = $event"
      @save="handleSaveWithComparison"
    />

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
          @click="activeTab = 'comparison'"
        >견적 비교</button>
      </div>
    </div>

    <!-- 견적 비교 탭 -->
    <QuoteComparisonPanel
      v-if="showComparisonTab && activeTab === 'comparison'"
      ref="comparisonPanelRef"
      :estimate-doc-id="String(estimateId)"
      :search-server-url="searchServerUrl"
      :order-mode="true"
      @saved="onComparisonSaved"
      @partner-selected="handleComparisonPartnerSelected"
    />

    <!-- BOM 검토 탭 (기존 뷰) -->
    <template v-if="!showComparisonTab || activeTab === 'bom'">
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
        :rfq-selected-rows="rfqSelectedRows"
        :set-row-ref="setResultRowRef"
        :set-expand-ref="setResultExpandRef"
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
        :pcb-item-list="effectiveItems"
        :selected-rows="selectedRows"
        :rfq-selected-rows="rfqSelectedRows"
        :deleted-count="deletedCount"
        :set-row-ref="setResultRowRef"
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
        mode="purchase"
        :style="{ width: isOriginVisible ? `${100 - originWidthPercent}%` : '100%' }"
        :pcb-item-list="effectiveItems"
        :selected-rows="selectedRows"
        :rfq-selected-rows="rfqSelectedRows"
        :deleted-count="deletedCount"
        :ordered="ordered"
        :global-margin-rate="orderSummary.globalMarginRate"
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
      :selected-item-count="rfqSelectedRows.size"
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
    <PurchaseOrderConfirmModal
      :is-open="orderConfirmOpen"
      :groups="pendingOrderGroups"
      :submitting="orderSubmitting"
      @close="orderConfirmOpen = false"
      @submit="handleOrderConfirmSubmit"
    />
    <ExternalPreviewModal
      :is-open="externalModalOpen"
      :pod-id="externalPodId"
      :partner-name="externalPartnerName"
      :queue-index="externalStepIndex + 1"
      :queue-total="externalSteps.length"
      @prev="handleExternalPrev"
      @next="handleExternalNext"
      @close="handleExternalClosed"
      @submitted="handleExternalSubmitted"
    />
    <ToastMessage />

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
