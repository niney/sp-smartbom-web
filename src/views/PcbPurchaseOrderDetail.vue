<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { useToast } from '../composables/useToast'
import { useCurrentUser } from '../composables/useCurrentUser'
import ToastMessage from '../components/ui/ToastMessage.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import PcbOrderModal from '../components/pcb/PcbOrderModal.vue'
import type { PcbOrderInitial, PcbOrderSubmit } from '../components/pcb/PcbOrderModal.vue'
import { uploadBomFile, getBomFileDownloadUrl } from '../services/uploadService'
import type { PcbCartDetail } from '../types/pcbCart'
import { SPEC_ROWS, rowValue, isRowVisible, resolveFileName } from '../types/pcbCart'
import type { PcbPartnerOrderDoc } from '../types/pcbPartnerOrderDoc'
import { partnerLabelOf, senderLabelOf, orderPriceText, destinationLabelOf } from '../types/pcbPartnerOrderDoc'
import { moneyWithSub } from '../utils/currency'
import PcbEqPanel from '../components/pcb/PcbEqPanel.vue'
import type { EqRole } from '../types/pcbEqWorkflow'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const { showToast } = useToast()
const { role, user } = useCurrentUser()

const docId = route.params.id as string

interface OrderFileRef {
  id: number
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType: string | null
}
interface EqHistoryEntry {
  at: string
  byRole: string
  fromStatus: string
  toStatus: string
  note: string
}

const loading = ref(false)
const error = ref<string | null>(null)
const order = ref<PcbPartnerOrderDoc | null>(null)
const cart = ref<PcbCartDetail | null>(null)
const files = ref<OrderFileRef[]>([])
const eqFiles = ref<OrderFileRef[]>([])
const eqHistory = ref<EqHistoryEntry[]>([])
const subOrders = ref<PcbPartnerOrderDoc[]>([])

// 견적에서 선정한 하위 협력사 + 하위 견적가 (MD 수주건 + 선정 있을 때만) — 하위 발주 기본값
interface SelectedSubPrep {
  subPartnerOrderId: number
  subMbNo: number
  subCompanyName: string | null
  subName: string | null
  subPrice: number | null
  subCurrency?: string | null
  subPriceOriginal?: number | null
  // 하위 견적의 부화폐(위안화) 박제값 + 하위 협력사 부화폐 설정값
  subSubCurrency?: string | null
  subSubPriceOriginal?: number | null
  subPartnerSubCurrency?: string | null
}
const selectedSubPrep = ref<SelectedSubPrep | null>(null)

const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')
const myMbNo = computed(() => user.value?.mbNo ?? null)

// 마스터딜러가 본인이 받은 발주서(수주건)를 보는 경우 — 하위 재발주 가능
const isInboundForMe = computed(() =>
  isMasterDealer.value && order.value != null && myMbNo.value != null && order.value.mbNo === myMbNo.value
)

// EQ 위임 — 마스터딜러 경유 발주서(관리자↔MD)는 하위 발주서의 EQ를 표시한다.
// eqDocId(액션 대상 발주서)·myEqRole(내 역할)·viaMasterDealer 는 서버가 계산해 내려준다.
const viaMasterDealer = ref(false)
const eqDocId = ref<number | null>(null)
const myEqRole = ref<EqRole | null>(null)
const eqFallback = ref(false)

const fetchDetail = async () => {
  loading.value = true
  error.value = null
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/${docId}`)
    const json: {
      result: boolean
      message?: string
      data?: {
        order: PcbPartnerOrderDoc
        cart: PcbCartDetail | null
        files: OrderFileRef[]
        eqFiles: OrderFileRef[]
        eqHistory: EqHistoryEntry[]
        subOrders: PcbPartnerOrderDoc[]
        selectedSubPrep?: SelectedSubPrep | null
        viaMasterDealer?: boolean
        eqDocId?: number | null
        myEqRole?: EqRole | null
        eqFallback?: boolean
      }
    } = await res.json()
    if (!json.result || !json.data) {
      error.value = json.message || '데이터를 찾을 수 없습니다.'
      return
    }
    order.value = json.data.order
    cart.value = json.data.cart
    files.value = json.data.files ?? []
    eqFiles.value = json.data.eqFiles ?? []
    eqHistory.value = json.data.eqHistory ?? []
    subOrders.value = json.data.subOrders ?? []
    selectedSubPrep.value = json.data.selectedSubPrep ?? null
    viaMasterDealer.value = json.data.viaMasterDealer ?? false
    eqDocId.value = json.data.eqDocId ?? null
    myEqRole.value = json.data.myEqRole ?? null
    eqFallback.value = json.data.eqFallback ?? false
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

// ── 마스터딜러 하위 재발주 ──
interface PartnerSummary {
  mbNo: number
  mbName: string | null
  mb2: string | null
}
const myPartners = ref<PartnerSummary[]>([])
const reorderTargetMbNo = ref('')
const overridePartner = ref(false)  // 견적 선정과 다른 하위로 변경할 때만 드롭다운 노출
const reorderModalOpen = ref(false)
const reorderModalTarget = ref<{ mbNo: number; label: string } | null>(null)
const reordering = ref(false)

const partnerSummaryLabel = (p: PartnerSummary) => p.mb2 || p.mbName || String(p.mbNo)

const myPartnerOptions = computed(() =>
  myPartners.value.map(p => ({ value: String(p.mbNo), label: partnerSummaryLabel(p) }))
)

const selectedSubLabel = computed(() => {
  const p = selectedSubPrep.value
  return p ? (p.subCompanyName || p.subName || String(p.subMbNo)) : ''
})
// 하위 발주 결제통화 = MD↔협력사 링크 통화(하위 견적행 결제통화 그대로). 보통 CNY.
const reorderModalCurrency = computed<string>(() => selectedSubPrep.value?.subCurrency || 'KRW')
// 하위 협력사 입력통화 설정값 — MD 재발주 입력 토글 노출용
const reorderModalSubCurrency = computed<string>(() => selectedSubPrep.value?.subPartnerSubCurrency || '')
const selectedSubPriceText = computed(() => {
  const p = selectedSubPrep.value
  if (!p) return null
  return moneyWithSub(p.subCurrency, p.subPriceOriginal, p.subPrice, p.subSubCurrency, p.subSubPriceOriginal)
})
const useSelectedSub = () => {
  overridePartner.value = false
  if (selectedSubPrep.value) reorderTargetMbNo.value = String(selectedSubPrep.value.subMbNo)
}

const fetchMyPartners = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/masterDealerPartners/myPartnerSummaries`)
    const json: { result: boolean; data?: PartnerSummary[] } = await res.json()
    myPartners.value = json.result && Array.isArray(json.data) ? json.data : []
  } catch {
    myPartners.value = []
  }
}

const subOrderOf = (mbNo: number) => subOrders.value.find(d => d.mbNo === mbNo) ?? null

const reorderModalInitial = computed<PcbOrderInitial | null>(() => {
  if (!reorderModalTarget.value) return null
  // 기존 발주가 있을 때만 initial 제공(모달이 '발주 수정'으로 표시). 신규는 quotePrice로 프리필.
  const doc = subOrderOf(reorderModalTarget.value.mbNo)
  if (!doc) return null
  return {
    orderPrice: doc.orderPrice,
    orderPriceOriginal: doc.orderPriceOriginal,
    exchangeRate: doc.orderExchangeRate,
    orderSubCurrency: doc.orderSubCurrency,
    orderSubPriceOriginal: doc.orderSubPriceOriginal,
    paymentTerms: doc.paymentTerms,
    remitted: doc.remittedAt != null,
    deliveryDate: doc.deliveryDate ? moment(doc.deliveryDate).format('YYYY-MM-DD') : null,
    memo: doc.memo,
    destinationCountry: doc.destinationCountry,
  }
})

// 신규 발주 시 발주가 기본값(참고가) — 견적 선정 하위의 하위 견적가. (수정 시엔 initial이 채우므로 null)
const reorderModalQuotePrice = computed<number | null>(() => {
  if (!reorderModalTarget.value || subOrderOf(reorderModalTarget.value.mbNo)) return null
  if (selectedSubPrep.value && reorderModalTarget.value.mbNo === selectedSubPrep.value.subMbNo) {
    return reorderModalCurrency.value !== 'KRW'
      ? selectedSubPrep.value.subPriceOriginal ?? null
      : selectedSubPrep.value.subPrice
  }
  return null
})

const openReorderModal = () => {
  const mbNo = Number(reorderTargetMbNo.value)
  if (!mbNo) {
    showToast('발주할 하위 협력사를 선택해주세요.', 'error')
    return
  }
  const summary = myPartners.value.find(p => p.mbNo === mbNo)
  reorderModalTarget.value = { mbNo, label: summary ? partnerSummaryLabel(summary) : String(mbNo) }
  reorderModalOpen.value = true
}

const openReorderEditModal = (doc: PcbPartnerOrderDoc) => {
  reorderModalTarget.value = { mbNo: doc.mbNo, label: partnerLabelOf(doc) }
  reorderModalOpen.value = true
}

const submitReorder = async (payload: PcbOrderSubmit) => {
  if (!order.value || !reorderModalTarget.value || reordering.value) return
  reordering.value = true
  try {
    let uploadedFiles: { uploadFileName: string; originFileName: string; pathToken: string; size: number }[] | null = null
    if (payload.file) {
      const uploadJson = await uploadBomFile(payload.file)
      if (!uploadJson.result || !uploadJson.data?.length) {
        showToast('첨부파일 업로드에 실패했습니다.', 'error')
        return
      }
      uploadedFiles = uploadJson.data
    }
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId: order.value.itId,
        mbNo: reorderModalTarget.value.mbNo,
        // A/S 회차 발주서(A)에서 하위 발주 시, 하위 발주서(B)도 같은 회차로 — 원주문(round 0) B 덮어쓰기 방지
        ...(order.value.reorderRound ? { reorderRound: order.value.reorderRound } : {}),
        orderPrice: payload.orderPrice,
        ...(payload.exchangeRate ? { exchangeRate: payload.exchangeRate } : {}),
        ...(payload.subCurrency ? { subCurrency: payload.subCurrency, subPriceOriginal: payload.subPriceOriginal, subExchangeRate: payload.subExchangeRate } : {}),
        paymentTerms: payload.paymentTerms || null,
        remittedAt: payload.remitted ? new Date().toISOString() : null,
        deliveryDate: payload.deliveryDate || null,
        memo: payload.memo,
        ...(payload.destinationCountry ? { destinationCountry: payload.destinationCountry } : {}),
        ...(uploadedFiles ? { files: uploadedFiles } : {}),
      }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '발주에 실패했습니다.', 'error')
      return
    }
    const priceText = moneyWithSub(reorderModalCurrency.value, payload.orderPrice, payload.orderPrice, payload.subCurrency, payload.subPriceOriginal)
    showToast(`${reorderModalTarget.value.label} 발주 완료 — 발주가 ${priceText}`, 'success')
    reorderModalOpen.value = false
    reorderModalTarget.value = null
    fetchDetail()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '발주에 실패했습니다.', 'error')
  } finally {
    reordering.value = false
  }
}

// 하위 발주 취소 — MD 가 본인 재발주를 삭제(백엔드: 발주 주체만, 하위 재발주 남으면 거부).
// 협력사 변경 = 취소 후 새 협력사 발주. 진행 상태/선적은 백엔드가 정리한다.
const cancelingSubId = ref<number | null>(null)
const cancelSubOrder = async (doc: PcbPartnerOrderDoc) => {
  const shipWarn = doc.shipmentCount > 0 ? `\n진행 중인 선적 ${doc.shipmentCount}건(첨부 포함)도 함께 삭제됩니다.` : ''
  if (!confirm(`${partnerLabelOf(doc)} 발주를 취소합니다.${shipWarn}\n되돌릴 수 없습니다.`)) return
  if (cancelingSubId.value != null) return
  cancelingSubId.value = doc.id
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/${doc.id}`, { method: 'DELETE' })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '발주 취소에 실패했습니다.', 'error')
      return
    }
    showToast(`${partnerLabelOf(doc)} 발주를 취소했습니다.`, 'success')
    fetchDetail()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '발주 취소에 실패했습니다.', 'error')
  } finally {
    cancelingSubId.value = null
  }
}

onMounted(() => {
  fetchDetail().then(() => {
    if (isInboundForMe.value) {
      fetchMyPartners()
      if (selectedSubPrep.value) reorderTargetMbNo.value = String(selectedSubPrep.value.subMbNo)
    }
  })
})

// ── 표시 헬퍼 ──
const writeDate = computed(() =>
  order.value?.writeDate ? moment(order.value.writeDate).format('YYYY-MM-DD HH:mm') : ''
)

const fileName = computed(() => resolveFileName(cart.value?.file))
const fileUrl = computed(() => (cart.value?.file ? `${samplepcbUrl}${cart.value.file}` : ''))

const formatSize = (size: number): string => {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

const qtyDisplay = computed(() => {
  const c = cart.value
  if (!c) return ''
  if (c.mqty) return `${c.mqty} / ${c.qty || ''}`
  return c.qty || ''
})

const visibleSpecRows = computed(() => {
  const c = cart.value
  if (!c) return []
  return SPEC_ROWS.filter(r => !r.colspan && isRowVisible(r, c))
})

const requestRow = computed(() => {
  const c = cart.value
  if (!c) return null
  const row = SPEC_ROWS.find(r => r.colspan && isRowVisible(r, c))
  if (!row) return null
  return { label: row.label, value: rowValue(row, c) }
})
</script>

<template>
  <div class="p-6">
    <div style="max-width: 1200px">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">PCB 발주서</h1>
      <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
        PCB
      </span>
      <span v-if="order" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
        발주번호 {{ order.id }} · 견적번호 Q{{ order.itId }}
      </span>
      <span v-if="order" class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(order.status)">
        {{ order.status }}
      </span>
      <span v-if="viaMasterDealer" class="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-400">
        마스터딜러 경유
      </span>
      <button
        @click="router.push('/pcb-shipment-tracking')"
        class="ml-auto cursor-pointer rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        물류/선적으로 이동
      </button>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>
    <div v-else-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
      {{ error }}
    </div>

    <template v-else-if="order">
      <!-- 발주 정보 메타 카드 -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <div class="grid gap-4" style="grid-template-columns: repeat(6, 1fr)">
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">발주처</div>
            <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ senderLabelOf(order) }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">발주 대상</div>
            <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ partnerLabelOf(order) }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">배송 목적지</div>
            <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ destinationLabelOf(order.destinationCountry) }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">발주가</div>
            <div class="mt-1 text-sm font-medium tabular-nums text-gray-900 dark:text-white">
              {{ orderPriceText(order) }}
            </div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">결제조건</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">
              {{ order.paymentTerms || '-' }}
              <span v-if="order.remittedAt" class="ml-1 text-xs text-emerald-600 dark:text-emerald-400">송금완료</span>
            </div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">납기일</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">
              {{ order.deliveryDate ? moment(order.deliveryDate).format('YYYY-MM-DD') : '-' }}
            </div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">발주일</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ writeDate || '-' }}</div>
          </div>
        </div>
        <div v-if="order.memo" class="mt-3 border-t border-gray-100 pt-3 text-sm text-gray-700 dark:border-gray-800 dark:text-gray-300" style="white-space: pre-wrap; word-break: break-word">
          {{ order.memo }}
        </div>
      </div>

      <!-- 마스터딜러 하위 협력사 발주 -->
      <div v-if="isInboundForMe" class="mb-4 rounded-lg border border-violet-200 bg-violet-50/40 dark:border-violet-500/30 dark:bg-violet-500/[0.06]">
        <div class="flex items-center gap-3 border-b border-violet-200/60 px-4 py-3 dark:border-violet-500/20">
          <h2 class="text-sm font-bold text-gray-900 dark:text-white m-0">하위 협력사 발주</h2>
          <span class="rounded-md bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-400">
            마스터딜러
          </span>
          <div class="ml-auto flex items-center gap-2">
            <!-- 견적 선정 하위 고정 -->
            <template v-if="selectedSubPrep && !overridePartner">
              <span class="text-xs text-gray-600 dark:text-gray-300">
                발주 대상
                <span class="font-semibold text-gray-900 dark:text-white">{{ selectedSubLabel }}</span>
                <span class="ml-1 rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">견적 선정</span>
                <span v-if="selectedSubPriceText" class="ml-2 text-gray-500 dark:text-gray-400">하위 견적가 {{ selectedSubPriceText }}</span>
              </span>
              <button
                @click="openReorderModal"
                class="cursor-pointer rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-violet-700 dark:hover:bg-violet-500"
              >
                하위 협력사 발주
              </button>
              <button
                @click="overridePartner = true"
                class="cursor-pointer text-[11px] text-gray-400 underline hover:text-violet-500 dark:hover:text-violet-400"
              >
                다른 하위로 변경
              </button>
            </template>
            <!-- 직접 선택(견적 선정 없음 또는 변경) -->
            <template v-else>
              <SelectBox
                :options="myPartnerOptions"
                :model-value="reorderTargetMbNo"
                placeholder="하위 협력사 선택"
                auto-width
                @update:model-value="reorderTargetMbNo = $event"
              />
              <button
                @click="openReorderModal"
                class="cursor-pointer rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-violet-700 dark:hover:bg-violet-500"
              >
                하위 협력사 발주
              </button>
              <button
                v-if="selectedSubPrep"
                @click="useSelectedSub"
                class="cursor-pointer text-[11px] text-gray-400 underline hover:text-violet-500 dark:hover:text-violet-400"
              >
                견적 선정으로
              </button>
            </template>
          </div>
        </div>
        <div v-if="!selectedSubPrep" class="px-4 py-2 text-[11px] text-amber-600 dark:text-amber-400">
          견적에서 하위 협력사를 선정하지 않았습니다. 직접 선택해 발주하거나, PCB RFQ 상세에서 먼저 선정하세요.
        </div>
        <div v-if="myPartners.length === 0" class="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
          소속된 하위 협력사가 없습니다. 관리자에게 소속 등록을 요청하세요.
        </div>
        <table v-if="subOrders.length > 0" class="w-full text-sm text-left">
          <thead class="bg-white/60 text-gray-600 border-b border-violet-200/60 dark:bg-transparent dark:text-gray-400 dark:border-violet-500/20">
            <tr>
              <th class="px-4 py-2 font-medium">하위 협력사</th>
              <th class="px-4 py-2 font-medium w-24">상태</th>
              <th class="px-4 py-2 font-medium text-right w-32">발주가</th>
              <th class="px-4 py-2 font-medium w-36">결제조건</th>
              <th class="px-4 py-2 font-medium w-28">납기일</th>
              <th class="px-4 py-2 font-medium text-center w-28">선적</th>
              <th class="px-4 py-2 font-medium w-28">발주일</th>
              <th class="px-4 py-2 font-medium w-24 text-center">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-violet-100 dark:divide-violet-500/10">
            <tr v-for="sub in subOrders" :key="sub.id">
              <td class="px-4 py-2 text-gray-900 dark:text-white">{{ partnerLabelOf(sub) }}</td>
              <td class="px-4 py-2">
                <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(sub.status)">
                  {{ sub.status }}
                </span>
              </td>
              <td class="px-4 py-2 text-right tabular-nums text-gray-900 dark:text-white">
                {{ orderPriceText(sub) }}
              </td>
              <td class="px-4 py-2 text-gray-700 dark:text-gray-300">
                {{ sub.paymentTerms || '-' }}
                <span v-if="sub.remittedAt" class="ml-1 text-xs text-emerald-600 dark:text-emerald-400">송금완료</span>
              </td>
              <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ sub.deliveryDate ? moment(sub.deliveryDate).format('YYYY-MM-DD') : '-' }}</td>
              <td class="px-4 py-2 text-center text-xs">
                <span v-if="sub.shipmentCount === 0" class="text-gray-400">미시작</span>
                <span v-else-if="sub.doneCount === sub.shipmentCount" class="font-medium text-emerald-600 dark:text-emerald-400">완료</span>
                <span v-else class="text-gray-700 dark:text-gray-300">{{ sub.doneCount }}/{{ sub.shipmentCount }} 완료</span>
              </td>
              <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ sub.writeDate ? moment(sub.writeDate).format('YYYY-MM-DD') : '-' }}</td>
              <td class="px-4 py-2 text-center whitespace-nowrap">
                <button
                  @click="openReorderEditModal(sub)"
                  class="cursor-pointer text-xs text-gray-400 underline hover:text-violet-500 dark:hover:text-violet-400"
                >
                  수정
                </button>
                <span class="mx-1.5 text-gray-300 dark:text-gray-600">·</span>
                <button
                  @click="cancelSubOrder(sub)"
                  :disabled="cancelingSubId === sub.id"
                  class="cursor-pointer text-xs text-gray-400 underline hover:text-red-500 disabled:opacity-40 dark:hover:text-red-400"
                >
                  취소
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-else-if="myPartners.length > 0" class="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
          아직 하위 발주가 없습니다. 위에서 하위 협력사에 발주하세요.
        </div>
      </div>

      <!-- EQ 승인 / 생산 워크플로 (마스터딜러 경유면 하위 발주서 EQ로 위임) -->
      <PcbEqPanel
        v-if="eqDocId"
        :doc-id="eqDocId"
        :status="order.status"
        :my-role="myEqRole"
        :fallback="eqFallback"
        :eq-files="eqFiles"
        :eq-history="eqHistory"
        @updated="fetchDetail"
      />
      <div
        v-else-if="viaMasterDealer"
        class="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
      >
        마스터딜러가 하위 협력사에 발주하면 EQ 승인 / 생산 진행이 시작됩니다.
      </div>

      <!-- 선적 / 첨부 -->
      <div class="mb-4 grid gap-4" style="grid-template-columns: 1fr 1fr">
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">선적 진행</h2>
          <div class="flex items-center gap-3 text-sm">
            <span v-if="order.shipmentCount === 0" class="text-gray-400">선적 미시작</span>
            <span v-else-if="order.doneCount === order.shipmentCount" class="font-medium text-emerald-600 dark:text-emerald-400">
              선적 {{ order.shipmentCount }}건 모두 완료
            </span>
            <span v-else class="text-gray-700 dark:text-gray-300">
              선적 {{ order.shipmentCount }}건 중 {{ order.doneCount }}건 완료
            </span>
            <button
              @click="router.push('/pcb-shipment-tracking')"
              class="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
            >
              선적 진행하기
            </button>
          </div>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">발주 첨부파일</h2>
          <ul v-if="files.length > 0" class="space-y-1.5 text-sm">
            <li v-for="f in files" :key="f.id" class="flex items-center gap-2">
              <a
                :href="getBomFileDownloadUrl(f.pathToken)"
                target="_blank"
                rel="noopener"
                class="text-indigo-600 hover:underline dark:text-indigo-400"
                style="word-break: break-all"
              >{{ f.originFileName }}</a>
              <span class="text-[11px] text-gray-400">{{ formatSize(f.size) }}</span>
            </li>
          </ul>
          <p v-else class="text-sm text-gray-400">첨부파일 없음</p>
        </div>
      </div>

      <!-- PCB 파일 / 수량 -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <div class="grid gap-4" style="grid-template-columns: repeat(3, 1fr)">
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">아이템</div>
            <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ cart?.itName || order.itName || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">수량</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ qtyDisplay || order.ctQty || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">PCB 파일</div>
            <div class="mt-1 text-sm" style="word-break: break-all">
              <a
                v-if="fileUrl"
                :href="fileUrl"
                class="text-indigo-600 hover:underline dark:text-indigo-400"
                target="_blank"
                rel="noopener"
              >{{ fileName }}</a>
              <span v-else class="text-gray-900 dark:text-white">-</span>
            </div>
          </div>
        </div>
      </div>

      <!-- PCB 제작사양 -->
      <div v-if="cart" class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <h2 class="border-b border-gray-200 px-4 py-3 text-sm font-bold text-gray-900 dark:border-gray-700 dark:text-white">
          PCB 제작사양
        </h2>
        <div class="grid gap-x-6 gap-y-2 p-4 text-sm" style="grid-template-columns: 1fr 1fr">
          <div v-if="visibleSpecRows.length === 0" style="grid-column: span 2" class="text-center text-gray-400 py-6">
            표시할 스펙이 없습니다.
          </div>
          <div
            v-for="row in visibleSpecRows"
            :key="row.label"
            class="flex gap-3 border-b border-gray-100 pb-2 dark:border-gray-800"
          >
            <dt class="shrink-0 w-28 text-gray-500 dark:text-gray-400">{{ row.label }}</dt>
            <dd class="flex-1 text-gray-900 dark:text-gray-100" style="white-space: pre-wrap; word-break: break-word">{{ rowValue(row, cart!) }}</dd>
          </div>
        </div>
      </div>

      <!-- 요청사항 -->
      <div v-if="requestRow" class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <h2 class="mb-2 text-sm font-bold text-gray-900 dark:text-white">{{ requestRow.label }}</h2>
        <p class="text-sm text-gray-700 dark:text-gray-300" style="white-space: pre-wrap; word-break: break-word">{{ requestRow.value }}</p>
      </div>
    </template>

    </div>

    <!-- 하위 협력사 발주 모달 -->
    <PcbOrderModal
      :is-open="reorderModalOpen"
      title="하위 협력사 발주"
      :partner-label="reorderModalTarget?.label ?? ''"
      :quote-price="reorderModalQuotePrice"
      :settlement-currency="reorderModalCurrency"
      :input-currency="reorderModalSubCurrency"
      :krw-accounting="false"
      :initial="reorderModalInitial"
      :locked-destination="order?.destinationCountry || undefined"
      :submitting="reordering"
      @close="reorderModalOpen = false"
      @submit="submitReorder"
    />

    <ToastMessage />
  </div>
</template>
