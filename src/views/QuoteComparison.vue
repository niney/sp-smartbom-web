<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import type {
  BaseEstimateDetail,
  BaseEstimateDetailResponse,
  EstimateDetail,
  EstimateDetailListResponse,
  ItemDTO,
  SelectedPrice,
} from './RfqHistory.types'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const baseEstimate = ref<BaseEstimateDetail | null>(null)
const partnerDocs = ref<EstimateDetail[]>([])
const loading = ref(false)
const error = ref('')

// 선택 상태: estimateItemId → partnerEstimateItemId
const selectedPartners = ref(new Map<number, number>())
const fetchData = async () => {
  loading.value = true
  error.value = ''
  const id = route.params.id
  try {
    const [baseRes, partnerRes] = await Promise.all([
      authFetch(`${searchServerUrl}/api/spEstimates/${id}`),
      authFetch(`${searchServerUrl}/api/spPartnerEstimates/estimateDocuments/${id}`),
    ])
    const baseJson: BaseEstimateDetailResponse = await baseRes.json()
    const partnerJson: EstimateDetailListResponse = await partnerRes.json()

    if (baseJson.result) {
      baseEstimate.value = baseJson.data
    } else {
      error.value = baseJson.message || '기본 견적 데이터를 불러올 수 없습니다.'
      return
    }
    if (partnerJson.result) {
      partnerDocs.value = partnerJson.data || []
    }

    // 선정 상태 초기화: 기존 선정값 → 없으면 시스템 추천(최저가) 자동 선택
    const initMap = new Map<number, number>()
    const baseItems = baseEstimate.value?.items || []
    for (const baseItem of baseItems) {
      if (!baseItem.pcbPartDocId) continue

      // 기존 선정값 확인
      if (baseItem.selectedPartnerEstimateItemId) {
        for (const doc of partnerDocs.value) {
          const pItem = doc.items.find(
            (i) => i.pcbPartDocId === baseItem.pcbPartDocId && i.partnerEstimateItemId === baseItem.selectedPartnerEstimateItemId,
          )
          if (pItem) {
            initMap.set(pItem.estimateItemId, pItem.partnerEstimateItemId!)
            break
          }
        }
        continue
      }

      // 시스템 추천: 해당 부품의 협력사 중 최저가 자동 선택
      let bestItem: { estimateItemId: number; partnerEstimateItemId: number; unitPrice: number } | null = null
      for (const doc of partnerDocs.value) {
        const pItem = doc.items.find((i) => i.pcbPartDocId === baseItem.pcbPartDocId)
        if (!pItem?.partnerEstimateItemId || !pItem.partnerSelectedPrice?.unitPrice) continue
        if (!bestItem || pItem.partnerSelectedPrice.unitPrice < bestItem.unitPrice) {
          bestItem = {
            estimateItemId: pItem.estimateItemId,
            partnerEstimateItemId: pItem.partnerEstimateItemId,
            unitPrice: pItem.partnerSelectedPrice.unitPrice,
          }
        }
      }
      if (bestItem) {
        initMap.set(bestItem.estimateItemId, bestItem.partnerEstimateItemId)
      }
    }
    selectedPartners.value = initMap
  } catch (e) {
    console.error('Failed to fetch comparison data:', e)
    error.value = '데이터를 불러오는 중 오류가 발생했습니다.'
  } finally {
    loading.value = false
  }
}

// 납기 값을 일수로 변환 (날짜/텍스트 모두 지원)
const deliveryToDays = (value: string | null): number => {
  if (!value) return Infinity
  // 날짜 형식: 2025-04-01
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    return Math.max(0, moment(value).diff(moment(), 'days'))
  }
  // 텍스트 형식: "2주", "1개월", "3일" 등
  const match = value.match(/(\d+)\s*(일|주|개월|달|월)/)
  if (match) {
    const num = parseInt(match[1])
    const unit = match[2]
    if (unit === '일') return num
    if (unit === '주') return num * 7
    return num * 30 // 개월, 달, 월
  }
  return Infinity
}

const parseSelectedPrice = (json: string | null): SelectedPrice | null => {
  if (!json) return null
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

// 부품별 협력사 정보를 포함한 카드 데이터
interface PartnerRow {
  partnerName: string
  partnerEstimateItemId: number
  estimateItemId: number
  unitPrice: number | null
  totalPrice: number | null
  stock: number | null
  expectedDelivery: string | null
  dateCode: string | null
  deliveryDate: string | null
  isLowestPrice: boolean
  isShortestDelivery: boolean
}

interface ItemCard {
  pcbPartDocId: string
  partName: string | null
  description: string | null
  manufacturerName: string | null
  qty: number
  baseUnitPrice: number | null
  estimateItemId: number | null
  partners: PartnerRow[]
  recommendation: string
}

const itemCards = computed<ItemCard[]>(() => {
  if (!baseEstimate.value) return []

  return baseEstimate.value.items.map((baseItem) => {
    const baseParsed = parseSelectedPrice(baseItem.selectedPrice)

    // 해당 부품을 견적한 협력사만 수집
    const partners: PartnerRow[] = []
    let firstPartnerItem: ItemDTO | null = null

    for (const doc of partnerDocs.value) {
      const pItem = doc.items.find((i) => i.pcbPartDocId === baseItem.pcbPartDocId)
      if (!pItem || !pItem.partnerEstimateItemId) continue
      if (!firstPartnerItem) firstPartnerItem = pItem

      const up = pItem.partnerSelectedPrice?.unitPrice ?? null
      partners.push({
        partnerName: doc.partnerName || '-',
        partnerEstimateItemId: pItem.partnerEstimateItemId,
        estimateItemId: pItem.estimateItemId,
        unitPrice: up,
        totalPrice: up != null ? up * baseItem.qty : null,
        stock: pItem.partnerSelectedPrice?.stock ?? null,
        expectedDelivery: doc.expectedDelivery,
        dateCode: pItem.partnerDateCode ?? null,
        deliveryDate: pItem.partnerDeliveryDate ?? null,
        isLowestPrice: false,
        isShortestDelivery: false,
      })
    }

    // 최저가 / 최단납기 배지 계산 (모두 동일하면 배지 표시 안 함)
    if (partners.length > 1) {
      const prices = partners.filter((p) => p.unitPrice != null).map((p) => p.unitPrice!)
      const allSamePrice = prices.length > 0 && prices.every((v) => v === prices[0])
      const deliveryDays = partners.map((p) => deliveryToDays(p.expectedDelivery))
      const allSameDelivery = deliveryDays.every((v) => v === deliveryDays[0])

      if (!allSamePrice && prices.length > 0) {
        const minPrice = Math.min(...prices)
        for (const p of partners) {
          if (p.unitPrice != null && p.unitPrice === minPrice) p.isLowestPrice = true
        }
      }
      if (!allSameDelivery) {
        const minDays = Math.min(...deliveryDays)
        if (minDays < Infinity) {
          for (const p of partners) {
            if (deliveryToDays(p.expectedDelivery) === minDays) p.isShortestDelivery = true
          }
        }
      }
    }

    // 시스템 추천 사유 생성 (차이가 있을 때만)
    let recommendation = ''
    if (partners.length > 1) {
      const lowestPartner = partners.find((p) => p.isLowestPrice)
      const fastestPartner = partners.find((p) => p.isShortestDelivery)
      if (lowestPartner && fastestPartner && lowestPartner === fastestPartner) {
        recommendation = `${lowestPartner.partnerName}이(가) 최저가이면서 최단납기로 가장 적합합니다.`
      } else if (lowestPartner && fastestPartner) {
        recommendation = `${fastestPartner.partnerName}은(는) 단가가 다소 높으나 납기가 가장 빠르고 전량 공급이 가능하여 프로젝트 일정 준수에 적합합니다. (납기점수 40점 반영)`
      } else if (lowestPartner) {
        recommendation = `${lowestPartner.partnerName}이(가) 최저가로 비용 절감에 적합합니다.`
      } else if (fastestPartner) {
        recommendation = `${fastestPartner.partnerName}이(가) 최단납기로 일정 준수에 적합합니다.`
      }
    }

    return {
      pcbPartDocId: baseItem.pcbPartDocId,
      partName: firstPartnerItem?.partName ?? null,
      description: firstPartnerItem?.description ?? null,
      manufacturerName: firstPartnerItem?.manufacturerName ?? null,
      qty: baseItem.qty,
      baseUnitPrice: baseParsed?.unitPrice ?? firstPartnerItem?.selectedPrice?.unitPrice ?? null,
      estimateItemId: firstPartnerItem?.estimateItemId ?? null,
      partners,
      recommendation,
    }
  })
})

// 선정된 협력사 수
const selectedCount = computed(() => selectedPartners.value.size)
const totalItemCount = computed(() => itemCards.value.filter((c) => c.partners.length > 0).length)

// 라디오 변경 — 로컬 상태만 업데이트 (저장 안 함)
const onSelectPartner = (_card: ItemCard, partner: PartnerRow) => {
  if (!partner.estimateItemId) return
  selectedPartners.value.set(partner.estimateItemId, partner.partnerEstimateItemId)
}

// 초기화 — 확인 후 API 호출하여 모든 선정 해제
const resetting = ref(false)
const resetAllSelections = async () => {
  if (!confirm('모든 선정을 초기화하시겠습니까?')) return

  // 현재 로컬 선택 + API에서 가져온 기존 선정 항목 모두 수집
  const allEstimateItemIds = new Set<number>()
  for (const id of selectedPartners.value.keys()) {
    allEstimateItemIds.add(id)
  }
  for (const item of baseEstimate.value?.items || []) {
    if (item.selectedPartnerEstimateItemId) {
      for (const doc of partnerDocs.value) {
        const pItem = doc.items.find((i) => i.pcbPartDocId === item.pcbPartDocId)
        if (pItem) {
          allEstimateItemIds.add(pItem.estimateItemId)
          break
        }
      }
    }
  }

  if (allEstimateItemIds.size === 0) {
    selectedPartners.value = new Map()
    return
  }

  resetting.value = true
  try {
    const payload = Array.from(allEstimateItemIds).map((estimateItemId) => ({
      estimateItemId,
      partnerEstimateItemId: null,
    }))
    const res = await authFetch(
      `${searchServerUrl}/api/spEstimates/items/_batch/selectPartner`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    )
    const json = await res.json()
    if (json.result) {
      selectedPartners.value = new Map()
      // baseEstimate의 선정 상태도 클리어
      if (baseEstimate.value) {
        for (const item of baseEstimate.value.items) {
          item.selectedPartnerEstimateItemId = null
        }
      }
    } else {
      console.error('초기화 실패:', json.message)
    }
  } catch (e) {
    console.error('Failed to reset selections:', e)
  } finally {
    resetting.value = false
  }
}

// 저장 확인 모달
const showSaveModal = ref(false)
const updateStatus = ref<'skip' | '견적접수' | '협력사 견적완료'>('skip')

const openSaveModal = () => {
  if (selectedPartners.value.size === 0) return
  updateStatus.value = 'skip'
  showSaveModal.value = true
}

const closeSaveModal = () => {
  showSaveModal.value = false
}

// 저장 — 현재 선택 상태를 batch API로 전송
const saving = ref(false)
const confirmSave = async () => {
  showSaveModal.value = false
  saving.value = true
  try {
    const payload = Array.from(selectedPartners.value.entries()).map(
      ([estimateItemId, partnerEstimateItemId]) => ({
        estimateItemId,
        partnerEstimateItemId,
      }),
    )
    const res = await authFetch(
      `${searchServerUrl}/api/spEstimates/items/_batch/selectPartner`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    )
    const json = await res.json()
    if (!json.result) {
      console.error('저장 실패:', json.message)
      return
    }

    // 상태 업데이트 선택 시 호출
    if (updateStatus.value !== 'skip') {
      const id = route.params.id
      const newStatus = updateStatus.value
      const statusRes = await authFetch(
        `${searchServerUrl}/api/spEstimates/${id}/status`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus }),
        },
      )
      const statusJson = await statusRes.json()
      if (statusJson.result) {
        if (baseEstimate.value) {
          baseEstimate.value.status = newStatus
        }
      } else {
        console.error('상태 변경 실패:', statusJson.message)
      }
    }
  } catch (e) {
    console.error('Failed to save selections:', e)
  } finally {
    saving.value = false
  }
}

const isSelected = (partner: PartnerRow) => {
  return selectedPartners.value.get(partner.estimateItemId) === partner.partnerEstimateItemId
}

const isDisabled = (card: ItemCard) => !card.pcbPartDocId

const cardStatus = (card: ItemCard) => {
  if (!card.pcbPartDocId) return 'disabled'
  if (card.partners.length === 0) return 'no-partner'
  if (card.estimateItemId && selectedPartners.value.has(card.estimateItemId)) return 'selected'
  return 'pending'
}

const formatPrice = (price: number | null | undefined) => {
  if (price == null) return '-'
  return price.toLocaleString() + '원'
}

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatDelivery = (value: string | null) => {
  if (!value) return '-'
  // 이미 "2주", "1개월" 등 텍스트 형식이면 그대로 반환
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value
  const days = moment(value).diff(moment(), 'days')
  if (days <= 0) return '즉시'
  if (days <= 30) return `${Math.ceil(days / 7)}주`
  return `${Math.ceil(days / 30)}개월`
}

const statusStyle = (status: string | null) => {
  if (!status) return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
  const s = status.toLowerCase()
  if (s.includes('완료') || s.includes('확정'))
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
  if (s.includes('진행') || s.includes('요청'))
    return 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
  if (s.includes('취소') || s.includes('반려'))
    return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'
  return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
}

const goBack = () => {
  router.push({ name: 'RfqHistory' })
}

onMounted(() => {
  fetchData()
})
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="flex items-center justify-between mb-6">
      <div class="flex items-center gap-3">
        <button
          @click="goBack"
          class="rounded-lg p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors dark:hover:text-gray-300 dark:hover:bg-gray-700"
        >
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
          </svg>
        </button>
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">견적 비교</h1>
      </div>
      <div v-if="baseEstimate" class="flex items-center gap-3">
        <span class="text-sm text-gray-500 dark:text-gray-400">
          선정 {{ selectedCount }} / {{ totalItemCount }}건
        </span>
        <button
          v-if="selectedCount > 0"
          @click="resetAllSelections"
          :disabled="resetting"
          class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          {{ resetting ? '초기화 중...' : '초기화' }}
        </button>
        <button
          @click="openSaveModal"
          :disabled="saving || selectedCount === 0"
          class="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {{ saving ? '저장 중...' : '저장' }}
        </button>
      </div>
    </div>

    <!-- 로딩 -->
    <div v-if="loading" class="flex items-center justify-center py-20">
      <span class="text-gray-400">불러오는 중...</span>
    </div>

    <!-- 에러 -->
    <div v-else-if="error" class="flex items-center justify-center py-20">
      <span class="text-red-500">{{ error }}</span>
    </div>

    <!-- 데이터 -->
    <template v-else-if="baseEstimate">
      <!-- 견적서 기본 정보 -->
      <div class="rounded-lg border border-gray-200 bg-white p-5 mb-6 dark:border-gray-700 dark:bg-gray-800">
        <div class="grid grid-cols-4 gap-4 text-sm">
          <div>
            <dt class="text-gray-500 dark:text-gray-400">아이템명</dt>
            <dd class="font-medium text-gray-900 mt-0.5 dark:text-white">{{ baseEstimate.itName || baseEstimate.itId }}</dd>
          </div>
          <div>
            <dt class="text-gray-500 dark:text-gray-400">상태</dt>
            <dd class="mt-0.5">
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(baseEstimate.status)">
                {{ baseEstimate.status || '-' }}
              </span>
            </dd>
          </div>
          <div>
            <dt class="text-gray-500 dark:text-gray-400">예상 납기</dt>
            <dd class="text-gray-900 mt-0.5 dark:text-white">{{ formatDate(baseEstimate.expectedDelivery) }}</dd>
          </div>
          <div>
            <dt class="text-gray-500 dark:text-gray-400">요청일</dt>
            <dd class="text-gray-900 mt-0.5 dark:text-white">{{ formatDate(baseEstimate.writeDate) }}</dd>
          </div>
        </div>
      </div>

      <!-- 부품별 카드 리스트 -->
      <div class="space-y-4">
        <div
          v-for="card in itemCards"
          :key="card.pcbPartDocId"
          class="rounded-lg border bg-white dark:bg-gray-800"
          :class="[
            cardStatus(card) === 'selected' ? 'border-indigo-200 dark:border-indigo-800' : 'border-gray-200 dark:border-gray-700',
            isDisabled(card) ? 'opacity-50' : ''
          ]"
        >
          <!-- 카드 헤더 -->
          <div class="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-gray-700">
            <div class="flex items-center gap-3">
              <span class="text-base font-bold text-gray-900 dark:text-white">{{ card.partName || card.pcbPartDocId }}</span>
              <span class="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                필요수량: {{ card.qty }} EA
              </span>
            </div>
            <div>
              <span
                v-if="cardStatus(card) === 'disabled'"
                class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-400 dark:bg-gray-700 dark:text-gray-500"
              >
                선택 불가
              </span>
              <span
                v-else-if="cardStatus(card) === 'selected'"
                class="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400"
              >
                비교 완료
              </span>
              <span
                v-else-if="cardStatus(card) === 'no-partner'"
                class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-gray-700 dark:text-gray-400"
              >
                견적 없음
              </span>
              <span
                v-else
                class="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
              >
                선정 대기
              </span>
            </div>
          </div>

          <!-- 카드 본문: 협력사 테이블 -->
          <div v-if="card.partners.length > 0" class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="text-gray-500 text-xs border-b border-gray-100 dark:text-gray-400 dark:border-gray-700">
                  <th class="px-5 py-2 text-left font-medium w-12">선정</th>
                  <th class="px-4 py-2 text-left font-medium">공급처명</th>
                  <th class="px-4 py-2 text-right font-medium">공급가능</th>
                  <th class="px-4 py-2 text-right font-medium">단가</th>
                  <th class="px-4 py-2 text-right font-medium">총액</th>
                  <th class="px-4 py-2 text-left font-medium">납기</th>
                  <th class="px-4 py-2 text-left font-medium">D/C</th>
                  <th class="px-4 py-2 text-left font-medium">납기일</th>
                  <th class="px-4 py-2 text-left font-medium">배지</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="partner in card.partners"
                  :key="partner.partnerEstimateItemId"
                  class="border-b border-gray-50 last:border-b-0 hover:bg-gray-50 transition-colors dark:border-gray-700/50 dark:hover:bg-gray-700/30"
                  :class="isSelected(partner) ? 'bg-indigo-50/50 dark:bg-indigo-900/10' : ''"
                >
                  <td class="px-5 py-2.5">
                    <button
                      @click="onSelectPartner(card, partner)"
                      :disabled="isDisabled(card)"
                      class="flex items-center justify-center disabled:cursor-not-allowed"
                    >
                      <span
                        class="inline-flex items-center justify-center w-5 h-5 rounded-full border-2 transition-colors"
                        :class="isSelected(partner)
                          ? 'border-indigo-600 bg-indigo-600 dark:border-indigo-400 dark:bg-indigo-400'
                          : 'border-gray-300 hover:border-indigo-400 dark:border-gray-500 dark:hover:border-indigo-400'"
                      >
                        <span v-if="isSelected(partner)" class="w-2 h-2 rounded-full bg-white"></span>
                      </span>
                    </button>
                  </td>
                  <td class="px-4 py-2.5 font-medium text-gray-900 dark:text-white">{{ partner.partnerName }}</td>
                  <td class="px-4 py-2.5 text-right text-gray-700 dark:text-gray-300">
                    {{ partner.stock != null ? partner.stock.toLocaleString() : '-' }}
                  </td>
                  <td class="px-4 py-2.5 text-right font-medium text-gray-900 dark:text-white">
                    {{ formatPrice(partner.unitPrice) }}
                  </td>
                  <td class="px-4 py-2.5 text-right font-bold text-gray-900 dark:text-white">
                    {{ formatPrice(partner.totalPrice) }}
                  </td>
                  <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300">
                    {{ formatDelivery(partner.expectedDelivery) }}
                  </td>
                  <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300">
                    {{ partner.dateCode || '-' }}
                  </td>
                  <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300">
                    {{ partner.deliveryDate ? formatDate(partner.deliveryDate) : '-' }}
                  </td>
                  <td class="px-4 py-2.5">
                    <div class="flex gap-1.5">
                      <span
                        v-if="partner.isShortestDelivery"
                        class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                      >
                        최단납기
                      </span>
                      <span
                        v-if="partner.isLowestPrice"
                        class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                      >
                        최저가
                      </span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 견적 없음 -->
          <div v-else class="px-5 py-4 text-sm text-gray-400">
            요청된 협력사 견적이 없습니다.
          </div>

          <!-- 시스템 추천 사유 -->
          <div
            v-if="card.recommendation"
            class="px-5 py-3 border-t border-gray-100 bg-gray-50/50 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-400"
          >
            <span class="inline-flex items-center gap-1">
              <svg class="w-3.5 h-3.5 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z" clip-rule="evenodd" />
              </svg>
              시스템 추천 사유: {{ card.recommendation }}
            </span>
          </div>
        </div>
      </div>
    </template>
  </div>

  <!-- 저장 확인 모달 -->
  <div
    v-if="showSaveModal"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0, 0, 0, 0.6)"
    @click.self="closeSaveModal"
  >
    <div class="flex flex-col rounded-xl shadow-2xl bg-white dark:bg-[#1a1d23]" style="width: 460px; max-width: 90vw">
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-base font-bold text-gray-900 dark:text-white">저장 확인</h3>
        <button
          @click="closeSaveModal"
          class="rounded-lg p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors dark:hover:text-gray-300 dark:hover:bg-gray-700"
        >
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 본문 -->
      <div class="px-6 py-5">
        <p class="text-sm text-gray-700 dark:text-gray-300 mb-4">
          선정 내역을 저장합니다. 견적 상태를 변경하시겠습니까?
        </p>
        <div class="space-y-3">
          <label
            v-for="option in [
              { value: 'skip', label: '선정 내역만 저장', desc: '현재 상태를 유지합니다.' },
              { value: '견적접수', label: '견적접수로 상태 변경', desc: '견적 상태를 \'견적접수\'로 업데이트합니다.' },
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

      <!-- 푸터 -->
      <div class="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
        <button
          @click="closeSaveModal"
          class="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          취소
        </button>
        <button
          @click="confirmSave"
          class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
        >
          저장
        </button>
      </div>
    </div>
  </div>
</template>
