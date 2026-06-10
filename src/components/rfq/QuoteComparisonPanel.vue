<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { authFetch } from '../../services/fetchService'
import { deliveryToDays } from '../../services/deliveryService'
import type {
  BaseEstimateDetail,
  BaseEstimateDetailResponse,
  BaseEstimateItem,
  EstimateDetail,
  EstimateDetailListResponse,
  ItemDTO,
  SelectedPrice,
} from '../../views/RfqHistory.types'
import QuoteItemCardList from './QuoteItemCardList.vue'
import type { ItemCard, PartnerRow, PartnerSource } from './QuoteItemCardList.vue'
import { getBomQty, getNeededQty } from './rfqQty'
import { useToast } from '../../composables/useToast'

const props = defineProps<{
  estimateDocId: string
  searchServerUrl: string
  // BOM 발주 컨텍스트: 저장 시 partnerEstimateItemId 대신 orderPartnerEstimateItemId로 전송
  orderMode?: boolean
}>()

const emit = defineEmits<{
  saved: [status: string]
  'partner-selected': [payload: {
    estimateItemId: number
    partnerEstimateItemId: number
    selectedPrice: import('../../types/bom').SelectedPrice | null
    partnerName: string
  } | null]
}>()

const { showToast } = useToast()

const cards = ref<ItemCard[]>([])
const selectedPartners = ref(new Map<number, number>())
// 시스템 추천(자동 최저가)으로 채워진 선정 — 사용자가 클릭하면 이 맵에서 제거
const recommendedPartners = ref(new Map<number, number>())
const loading = ref(false)
const saving = ref(false)
const resetting = ref(false)
const baseEstimate = ref<BaseEstimateDetail | null>(null)
const partnerDocs = ref<EstimateDetail[]>([])

const selectedCount = computed(() => selectedPartners.value.size)
const recommendedCount = computed(() => recommendedPartners.value.size)
const totalItemCount = computed(() => cards.value.filter((c) => c.partners.length > 0).length)

const parseSelectedPrice = (json: string | null | undefined): SelectedPrice | null => {
  if (!json) return null
  try { return JSON.parse(json) } catch { return null }
}

// 발주 모드 & 해당 아이템에 발주 저장 이력(orderPartnerEstimateItemId)이 있으면 order 트랙,
// 없으면(=null) 레거시 selected* 트랙으로 동작 (아이템 단위 게이트)
const usesOrderTrack = (item: BaseEstimateItem): boolean =>
  !!props.orderMode && item.orderPartnerEstimateItemId != null

const resolveSelectedPartnerId = (item: BaseEstimateItem): number | null =>
  usesOrderTrack(item) ? item.orderPartnerEstimateItemId ?? null : item.selectedPartnerEstimateItemId

const resolveSelectedPrice = (item: BaseEstimateItem): string | null =>
  usesOrderTrack(item) ? item.orderSelectedPrice ?? item.selectedPrice : item.selectedPrice

const isCheckedItem = (analysisMeta: unknown): boolean => {
  const meta = (analysisMeta || {}) as { checked?: boolean; deleted?: boolean; isPcb?: boolean }
  if (meta.deleted === true) return false
  // checked가 명시적으로 false면 제외, undefined면 isPcb=true일 때 기본 체크로 간주
  if (meta.checked === false) return false
  if (meta.checked === undefined && meta.isPcb !== true) return false
  return true
}

// mbNo 6035/6036/6045 = 서버에 시드된 외부 공급사 가상 회원 (배지 구분용)
const EXTERNAL_MB_NO: Record<number, Exclude<PartnerSource, 'partner'>> = {
  6035: 'digikey',
  6036: 'unikeyic',
  6045: 'samplepcb',
}

const fetchData = async () => {
  loading.value = true
  try {
    const [baseRes, partnerRes] = await Promise.all([
      authFetch(`${props.searchServerUrl}/api/spEstimates/${props.estimateDocId}`),
      authFetch(`${props.searchServerUrl}/api/spPartnerEstimates/estimateDocuments/${props.estimateDocId}`),
    ])
    const baseJson: BaseEstimateDetailResponse = await baseRes.json()
    const partnerJson: EstimateDetailListResponse = await partnerRes.json()

    if (!baseJson.result) return
    const base = baseJson.data
    baseEstimate.value = base
    const partners = partnerJson.result ? (partnerJson.data || []) : []
    partnerDocs.value = partners

    // BOM 검토에서 체크된 아이템만 필터링
    const checkedBaseItems = base.items.filter((item) => isCheckedItem(item.analysisMeta))

    // 세트수량 반영 필요수량 (세트 정보 없는 견적서는 null → 기존 동작)
    const setQty = base.setQuantity ?? null
    const spareQty = base.spareQuantity ?? null
    const hasSetInfo = setQty != null || spareQty != null
    const neededOf = (item: BaseEstimateItem): number | null =>
      hasSetInfo ? getNeededQty(item, setQty, spareQty) : null

    // 선정 초기화
    const initMap = new Map<number, number>()
    const recMap = new Map<number, number>()
    for (const baseItem of checkedBaseItems) {
      if (!baseItem.pcbPartDocId) continue
      const selectedPartnerId = resolveSelectedPartnerId(baseItem)
      if (selectedPartnerId) {
        for (const doc of partners) {
          const pItem = doc.items.find(
            (i) => i.pcbPartDocId === baseItem.pcbPartDocId && i.partnerEstimateItemId === selectedPartnerId,
          )
          if (pItem) { initMap.set(pItem.estimateItemId, pItem.partnerEstimateItemId!); break }
        }
        continue
      }
      // 추천: 필요수량 충족 협력사 중 최저 단가 우선, 충족자가 없으면 전체 최저 단가
      const needed = neededOf(baseItem)
      type Candidate = { estimateItemId: number; partnerEstimateItemId: number; unitPrice: number }
      let bestItem: Candidate | null = null
      let bestSatisfying: Candidate | null = null
      for (const doc of partners) {
        const pItem = doc.items.find((i) => i.pcbPartDocId === baseItem.pcbPartDocId)
        if (!pItem?.partnerEstimateItemId || !pItem.partnerSelectedPrice?.unitPrice) continue
        const cand = { estimateItemId: pItem.estimateItemId, partnerEstimateItemId: pItem.partnerEstimateItemId, unitPrice: pItem.partnerSelectedPrice.unitPrice }
        if (!bestItem || cand.unitPrice < bestItem.unitPrice) bestItem = cand
        if (needed != null && (pItem.partnerSelectedPrice.qty ?? 0) >= needed) {
          if (!bestSatisfying || cand.unitPrice < bestSatisfying.unitPrice) bestSatisfying = cand
        }
      }
      const pick = bestSatisfying ?? bestItem
      if (pick) {
        initMap.set(pick.estimateItemId, pick.partnerEstimateItemId)
        recMap.set(pick.estimateItemId, pick.partnerEstimateItemId)
      }
    }
    selectedPartners.value = initMap
    recommendedPartners.value = recMap

    // 카드 생성 (체크된 아이템만)
    cards.value = checkedBaseItems.map((baseItem) => {
      const baseParsed = parseSelectedPrice(resolveSelectedPrice(baseItem))
      const needed = neededOf(baseItem)
      const rows: PartnerRow[] = []
      let firstPartnerItem: ItemDTO | null = null

      for (const doc of partners) {
        const pItem = doc.items.find((i) => i.pcbPartDocId === baseItem.pcbPartDocId)
        if (!pItem || !pItem.partnerEstimateItemId) continue
        if (!firstPartnerItem) firstPartnerItem = pItem

        const partnerPrice = pItem.partnerSelectedPrice
        const unitPrice = partnerPrice?.unitPrice ?? null
        const qty = partnerPrice?.qty ?? null
        const totalPrice = unitPrice != null && qty != null ? unitPrice * qty : null

        rows.push({
          source: EXTERNAL_MB_NO[doc.mbNo] ?? 'partner',
          partnerName: doc.partnerName || '-',
          partnerEstimateItemId: pItem.partnerEstimateItemId,
          estimateItemId: pItem.estimateItemId,
          unitPrice,
          qty,
          totalPrice,
          stock: partnerPrice?.stock ?? null,
          expectedDelivery: doc.expectedDelivery,
          dateCode: pItem.partnerDateCode ?? null,
          deliveryDate: pItem.partnerDeliveryDate ?? null,
          pkg: partnerPrice?.pkg ?? null,
          isLowestPrice: false,
          isShortestDelivery: false,
          isUnderNeeded: needed != null && unitPrice != null && (qty ?? 0) < needed,
          selectedPrice: partnerPrice ?? null,
        })
      }

      if (rows.length > 1) {
        const prices = rows.filter((p) => p.unitPrice != null).map((p) => p.unitPrice!)
        const allSamePrice = prices.length > 0 && prices.every((v) => v === prices[0])
        const dDays = rows.map((p) => deliveryToDays(p.expectedDelivery))
        const allSameDelivery = dDays.every((v) => v === dDays[0])
        if (!allSamePrice && prices.length > 0) {
          const minPrice = Math.min(...prices)
          for (const p of rows) { if (p.unitPrice != null && p.unitPrice === minPrice) p.isLowestPrice = true }
        }
        if (!allSameDelivery) {
          const minDays = Math.min(...dDays)
          if (minDays < Infinity) {
            for (const p of rows) {
              if (deliveryToDays(p.expectedDelivery) === minDays) p.isShortestDelivery = true
            }
          }
        }
      }

      let recommendation = ''
      if (rows.length > 1) {
        const lowestP = rows.find((p) => p.isLowestPrice)
        const fastestP = rows.find((p) => p.isShortestDelivery)
        if (lowestP && fastestP && lowestP === fastestP) recommendation = `${lowestP.partnerName}이(가) 최저가이면서 최단납기로 가장 적합합니다.`
        else if (lowestP && fastestP) recommendation = `${fastestP.partnerName}은(는) 납기가 가장 빠르고, ${lowestP.partnerName}이(가) 최저가입니다.`
        else if (lowestP) recommendation = `${lowestP.partnerName}이(가) 최저가로 비용 절감에 적합합니다.`
        else if (fastestP) recommendation = `${fastestP.partnerName}이(가) 최단납기로 일정 준수에 적합합니다.`
      }

      // 세트 반영 필요수량 충족 여부를 추천 문구에 반영
      if (needed != null) {
        const priced = rows.filter((p) => p.unitPrice != null)
        const satisfying = priced.filter((p) => !p.isUnderNeeded)
        if (priced.length > 0 && satisfying.length === 0) {
          recommendation = `${recommendation} 모든 공급처가 필요수량(${needed.toLocaleString()}개) 미달입니다 — 수량 재요청 검토가 필요합니다.`.trim()
        } else {
          const lowestP = priced.find((p) => p.isLowestPrice)
          if (lowestP?.isUnderNeeded && satisfying.length > 0) {
            const okLowest = satisfying.reduce((a, b) => (a.unitPrice! <= b.unitPrice! ? a : b))
            recommendation = `${recommendation} 최저가 ${lowestP.partnerName}은(는) 필요수량 미달이라 수량을 충족하는 ${okLowest.partnerName}을(를) 추천합니다.`.trim()
          }
        }
      }

      const basePart = baseItem.pcbPart
      return {
        pcbPartDocId: baseItem.pcbPartDocId,
        partName: basePart?.partName ?? firstPartnerItem?.partName ?? null,
        description: basePart?.description ?? firstPartnerItem?.description ?? null,
        manufacturerName: basePart?.manufacturerName ?? firstPartnerItem?.manufacturerName ?? null,
        qty: baseItem.qty,
        neededQty: needed,
        neededQtyTooltip: needed != null
          ? `BOM ${getBomQty(baseItem)}개 × (세트 ${setQty ?? 1} + 예비 ${spareQty ?? 0}) = ${needed.toLocaleString()}개`
          : null,
        baseUnitPrice: baseParsed?.unitPrice ?? firstPartnerItem?.selectedPrice?.unitPrice ?? null,
        estimateItemId: firstPartnerItem?.estimateItemId ?? baseItem.id ?? null,
        partners: rows,
        recommendation,
      }
    })
    // 초기 선정을 BomReview에 반영
    for (const [estimateItemId, partnerEstimateItemId] of initMap) {
      for (const card of cards.value) {
        const partner = card.partners.find(p => p.estimateItemId === estimateItemId && p.partnerEstimateItemId === partnerEstimateItemId)
        if (partner) {
          emit('partner-selected', {
            estimateItemId: partner.estimateItemId,
            partnerEstimateItemId: partner.partnerEstimateItemId,
            selectedPrice: partner.selectedPrice,
            partnerName: partner.partnerName,
          })
          break
        }
      }
    }
  } catch (e) {
    console.error('Failed to fetch comparison data:', e)
  } finally {
    loading.value = false
  }
}

const onSelectPartner = (_card: ItemCard, partner: PartnerRow) => {
  selectedPartners.value.set(partner.estimateItemId, partner.partnerEstimateItemId)
  // 사용자가 명시적으로 선택했으므로 추천 상태에서 제거
  recommendedPartners.value.delete(partner.estimateItemId)
  emit('partner-selected', {
    estimateItemId: partner.estimateItemId,
    partnerEstimateItemId: partner.partnerEstimateItemId,
    selectedPrice: partner.selectedPrice,
    partnerName: partner.partnerName,
  })
}

const resetAllSelections = async () => {
  if (!confirm('모든 선정을 초기화하시겠습니까?')) return

  const allIds = new Set<number>()
  for (const id of selectedPartners.value.keys()) allIds.add(id)
  for (const item of baseEstimate.value?.items || []) {
    if (!isCheckedItem(item.analysisMeta)) continue
    if (resolveSelectedPartnerId(item)) {
      for (const doc of partnerDocs.value) {
        const pItem = doc.items.find((i) => i.pcbPartDocId === item.pcbPartDocId)
        if (pItem) { allIds.add(pItem.estimateItemId); break }
      }
    }
  }

  if (allIds.size === 0) { selectedPartners.value = new Map(); return }

  resetting.value = true
  try {
    // 발주 모드면 order 트랙(orderPartnerEstimateItemId)을 클리어 → 해당 아이템은 레거시 선정으로 복귀
    const partnerKey = props.orderMode ? 'orderPartnerEstimateItemId' : 'partnerEstimateItemId'
    const payload = Array.from(allIds).map((estimateItemId) => ({ estimateItemId, [partnerKey]: null }))
    const res = await authFetch(`${props.searchServerUrl}/api/spEstimates/items/_batch/selectPartner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (json.result) {
      selectedPartners.value = new Map()
      recommendedPartners.value = new Map()
      if (baseEstimate.value) {
        for (const item of baseEstimate.value.items) {
          if (props.orderMode) item.orderPartnerEstimateItemId = null
          else item.selectedPartnerEstimateItemId = null
        }
      }
      emit('partner-selected', null)
    }
  } catch (e) {
    console.error('Failed to reset selections:', e)
  } finally {
    resetting.value = false
  }
}

// 저장 확인 모달
const showSaveModal = ref(false)
const updateStatus = ref<'skip' | '협력사 견적완료'>('skip')

const openSaveModal = () => {
  if (selectedPartners.value.size === 0) {
    showToast('저장할 선정 항목이 없습니다.', 'error')
    return
  }
  updateStatus.value = 'skip'
  showSaveModal.value = true
}

const confirmSave = async () => {
  showSaveModal.value = false
  saving.value = true
  try {
    const partnerKey = props.orderMode ? 'orderPartnerEstimateItemId' : 'partnerEstimateItemId'
    const payload = Array.from(selectedPartners.value.entries()).map(
      ([estimateItemId, partnerEstimateItemId]) => ({ estimateItemId, [partnerKey]: partnerEstimateItemId }),
    )
    const res = await authFetch(`${props.searchServerUrl}/api/spEstimates/items/_batch/selectPartner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (!json.result) {
      console.error('저장 실패:', json.message)
      return
    }

    // 저장된 선정은 더 이상 추천이 아닌 사용자 선택으로 간주
    recommendedPartners.value = new Map()
    if (baseEstimate.value) {
      for (const [estimateItemId, partnerEstimateItemId] of selectedPartners.value) {
        for (const item of baseEstimate.value.items) {
          const partnerDoc = partnerDocs.value.find(d => d.items.some(i => i.estimateItemId === estimateItemId && i.pcbPartDocId === item.pcbPartDocId))
          if (partnerDoc) {
            if (props.orderMode) item.orderPartnerEstimateItemId = partnerEstimateItemId
            else item.selectedPartnerEstimateItemId = partnerEstimateItemId
            break
          }
        }
      }
    }

    // 상태 변경
    if (updateStatus.value !== 'skip') {
      const statusRes = await authFetch(`${props.searchServerUrl}/api/spEstimates/${props.estimateDocId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: updateStatus.value }),
      })
      const statusJson = await statusRes.json()
      if (statusJson.result) {
        if (baseEstimate.value) baseEstimate.value.status = updateStatus.value
      } else {
        console.error('상태 변경 실패:', statusJson.message)
      }
    }

    emit('saved', updateStatus.value)
  } catch (e) {
    console.error('Failed to save selections:', e)
  } finally {
    saving.value = false
  }
}

defineExpose({ openSaveModal })

watch(() => props.estimateDocId, () => fetchData(), { immediate: true })
</script>

<template>
  <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>
  <template v-else-if="cards.length > 0">
    <div class="flex items-center justify-between mb-3">
      <div class="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400">
        <span>선정 {{ selectedCount }} / {{ totalItemCount }}건</span>
        <span v-if="recommendedCount > 0" class="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
          <span class="inline-flex items-center justify-center w-3 h-3 rounded-full border-2 border-dashed border-amber-500 dark:border-amber-400"></span>
          추천 {{ recommendedCount }}건 (미저장)
        </span>
      </div>
      <button
        v-if="selectedCount > 0"
        :disabled="resetting"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer
          dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        @click="resetAllSelections"
      >
        {{ resetting ? '초기화 중...' : '초기화' }}
      </button>
    </div>
    <QuoteItemCardList
      :item-cards="cards"
      :selected-partners="selectedPartners"
      :recommended-partners="recommendedPartners"
      @select-partner="onSelectPartner"
    />
  </template>
  <div v-else class="py-12 text-center text-gray-400">비교할 견적 데이터가 없습니다.</div>

  <!-- 저장 확인 모달 -->
  <div
    v-if="showSaveModal"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0, 0, 0, 0.6)"
    @click.self="showSaveModal = false"
  >
    <div class="flex flex-col rounded-xl shadow-2xl bg-white dark:bg-[#1a1d23]" style="width: 460px; max-width: 90vw">
      <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-base font-bold text-gray-900 dark:text-white">저장 확인</h3>
        <button
          @click="showSaveModal = false"
          class="rounded-lg p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer dark:hover:text-gray-300 dark:hover:bg-gray-700"
        >
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div class="px-6 py-5">
        <p class="text-sm text-gray-700 dark:text-gray-300 mb-4">
          선정 내역을 저장합니다. 견적 상태를 변경하시겠습니까?
        </p>
        <div class="space-y-3">
          <label
            v-for="option in [
              { value: 'skip', label: '선정 내역만 저장', desc: '현재 상태를 유지합니다.' },
              { value: '협력사 견적완료', label: '협력사 견적완료로 상태 변경', desc: '견적 상태를 \'협력사 견적완료\'로 업데이트합니다.' },
            ]"
            :key="option.value"
            class="flex items-center gap-3 rounded-lg border px-4 py-3 cursor-pointer transition-colors"
            :class="updateStatus === option.value
              ? 'border-indigo-200 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-900/20'
              : 'border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800'"
          >
            <span
              class="inline-flex items-center justify-center w-5 h-5 rounded-full border-2 transition-colors"
              :class="updateStatus === option.value
                ? 'border-indigo-600 bg-indigo-600 dark:border-indigo-400 dark:bg-indigo-400'
                : 'border-gray-300 dark:border-gray-500'"
            >
              <span v-if="updateStatus === option.value" class="w-2 h-2 rounded-full bg-white"></span>
            </span>
            <input type="radio" v-model="updateStatus" :value="option.value" class="sr-only" />
            <div>
              <span class="text-sm font-medium text-gray-900 dark:text-white">{{ option.label }}</span>
              <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{{ option.desc }}</p>
            </div>
          </label>
        </div>
      </div>
      <div class="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
        <button
          @click="showSaveModal = false"
          class="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          취소
        </button>
        <button
          @click="confirmSave"
          class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors cursor-pointer"
        >
          저장
        </button>
      </div>
    </div>
  </div>
</template>
