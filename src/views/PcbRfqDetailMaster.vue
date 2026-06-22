<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { getBomFileDownloadUrl } from '../services/uploadService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import { statusStyle } from '../utils/statusStyle'
import { moneyWithSub, moneyText } from '../utils/currency'
import type { PcbCartDetail } from '../types/pcbCart'
import { SPEC_ROWS, rowValue, isRowVisible, resolveFileName } from '../types/pcbCart'
import type { Partner } from '../types/bom'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const { showToast } = useToast()

const orderId = route.params.id as string

// 마스터딜러가 관리자로부터 받은 RFQ 행
interface PcbMasterOrderInfo {
  id: number
  itId: string
  partnerMbNo: number
  parentMbNo: number
  status: string
  price: number | null
  memo: string | null
  // 관리자가 마스터딜러에게 제시한 납기 요청일 — 하위 협력사 요청 시 기본값으로 상속
  suggestedDeliveryDate?: string | null
  quotedDeliveryDate?: string | null
  selectedSubPartnerOrderId: number | null
  marginRate: number | null
  writeDate: string
  modifyDate: string | null
}

interface QuoteFile {
  id: number
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType: string | null
}

// 하위 협력사 견적행
interface PcbSubOrder {
  id: number
  partnerMbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  status: string
  price: number | null
  currency?: string | null
  priceOriginal?: number | null
  subCurrency?: string | null
  subPriceOriginal?: number | null
  memo: string | null
  // 예상 배송일 — MD가 하위에 요청한 날(suggested) / 하위가 회신한 날(quoted)
  suggestedDeliveryDate?: string | null
  quotedDeliveryDate?: string | null
  files: QuoteFile[]
}

const loading = ref(false)
const saving = ref(false)
const cancelling = ref(false)
const confirmCancelOpen = ref(false)
const error = ref<string | null>(null)
const order = ref<PcbMasterOrderInfo | null>(null)
const cart = ref<PcbCartDetail | null>(null)
const subs = ref<PcbSubOrder[]>([])
const myPartnerMbNos = ref<number[]>([])

// 선정 상태: 하위 견적행 id + 마진(%)
const sel = ref<{ subId: number | null; margin: number }>({ subId: null, margin: 0 })

// 레거시 규칙: 견적요청~견적완료 상태에서만 선정/수정 가능 (관리자 최종 선정 후엔 잠금)
const editable = computed(() =>
  !!order.value && ['협력사 견적요청', '협력사 견적완료'].includes(order.value.status)
)

// 저장된(박제된) 선정이 있는지 — 취소 가능 여부 판단
const hasSelection = computed(() => order.value?.selectedSubPartnerOrderId != null)

// 하위 협력사에게 제시할 기본 납기 요청일 — 관리자가 마스터딜러에게 제시한 날짜를 상속, 없으면 오늘+표준일
const DEFAULT_LEAD_DAYS = 7
const defaultDeliveryDate = computed(() => {
  const s = order.value?.suggestedDeliveryDate
  if (s) return moment(s).format('YYYY-MM-DD')
  return moment().add(DEFAULT_LEAD_DAYS, 'days').format('YYYY-MM-DD')
})

// 하위 협력사 예상 배송일 — 비교·선정 표시용 (회신값 기준). 요청일(suggested) 대비 변경 여부도.
const fmtDate = (d?: string | null): string | null => (d ? moment(d).format('YYYY-MM-DD') : null)
const subDateChanged = (s: PcbSubOrder): boolean => {
  const req = fmtDate(s.suggestedDeliveryDate), q = fmtDate(s.quotedDeliveryDate)
  return !!req && !!q && req !== q
}
const subDateDiffDays = (s: PcbSubOrder): number =>
  moment(fmtDate(s.quotedDeliveryDate)).diff(moment(fmtDate(s.suggestedDeliveryDate)), 'days')
const subIsPast = (s: PcbSubOrder): boolean => {
  const q = fmtDate(s.quotedDeliveryDate)
  return !!q && moment(q).isBefore(moment().startOf('day'))
}
const repliedSubDates = computed(() => subs.value.map(s => fmtDate(s.quotedDeliveryDate)).filter((d): d is string => !!d))
const earliestSubDate = computed(() => (repliedSubDates.value.length ? repliedSubDates.value.slice().sort()[0] : null))
const subIsEarliest = (s: PcbSubOrder): boolean =>
  !!fmtDate(s.quotedDeliveryDate) && earliestSubDate.value != null && fmtDate(s.quotedDeliveryDate) === earliestSubDate.value
  && repliedSubDates.value.length > 1 && new Set(repliedSubDates.value).size > 1

const fetchAll = async () => {
  loading.value = true
  error.value = null
  try {
    const [dRes, sRes, pRes] = await Promise.all([
      authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/${orderId}/detail`),
      authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/masterDealer/${orderId}/subs`),
      authFetch(`${searchServerUrl}/api/masterDealerPartners/myPartners`),
    ])
    const dJson: {
      result: boolean
      message?: string
      data?: { order: PcbMasterOrderInfo; cart: PcbCartDetail | null }
    } = await dRes.json()
    if (!dJson.result || !dJson.data) {
      error.value = dJson.message || '데이터를 찾을 수 없습니다.'
      return
    }
    order.value = dJson.data.order
    cart.value = dJson.data.cart

    const sJson: { result: boolean; data?: PcbSubOrder[] } = await sRes.json()
    subs.value = sJson.result ? (sJson.data ?? []) : []

    const pJson: { result: boolean; data?: number[] } = await pRes.json()
    myPartnerMbNos.value = pJson.result ? (pJson.data ?? []) : []

    // 저장된 선정/마진 복원
    sel.value = {
      subId: order.value.selectedSubPartnerOrderId ?? null,
      margin: order.value.marginRate ?? 0,
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

onMounted(fetchAll)

const selectedSub = computed(() => subs.value.find(s => s.id === sel.value.subId) ?? null)

// 하위 견적 제출 여부 — USD 는 선정 전 price(KRW)가 null 이라 원본 기준
const isQuoted = (s: { priceOriginal?: number | null; price: number | null }) =>
  s.priceOriginal != null || s.price != null

// 최종 견적가 미리보기 = 하위 선정가 × (1 + 마진/100), 하위 결제통화(MD↔협력사) 기준.
// 관리자 회신 시 결제통화(관리자↔MD)로 환산·박제하는 건 선정 시 백엔드가 처리한다.
const finalCcy = computed<string>(() => selectedSub.value?.currency || 'KRW')
const finalPrice = computed(() => {
  const s = selectedSub.value
  if (!s) return null
  const factor = 1 + (sel.value.margin || 0) / 100
  if (finalCcy.value !== 'KRW') {
    return s.priceOriginal != null ? Math.round(s.priceOriginal * factor * 100) / 100 : null
  }
  return s.price != null ? Math.round(s.price * factor) : null
})
const finalPriceText = computed(() => moneyText(finalCcy.value, finalPrice.value))

const pick = (sub: PcbSubOrder) => {
  if (!editable.value || !isQuoted(sub)) return
  sel.value.subId = sub.id
}

const save = async () => {
  if (!editable.value || saving.value) return
  saving.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/masterDealer/${orderId}/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subPartnerOrderId: sel.value.subId, marginRate: sel.value.margin || 0 }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '저장에 실패했습니다.', 'error')
      return
    }
    showToast('선정/마진을 저장했습니다.', 'success')
    await fetchAll()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '저장에 실패했습니다.', 'error')
  } finally {
    saving.value = false
  }
}

// 선정 취소 — 박제된 선정/마진/견적가를 비우고 '협력사 견적요청' 단계로 되돌린다.
// 백엔드 select 엔드포인트에 subPartnerOrderId=null 로 호출하면 해제 로직이 처리한다.
const cancelSelection = async () => {
  if (!editable.value || cancelling.value) return
  cancelling.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/masterDealer/${orderId}/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subPartnerOrderId: null, marginRate: 0 }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '선정 취소에 실패했습니다.', 'error')
      return
    }
    confirmCancelOpen.value = false
    showToast('선정을 취소했습니다.', 'success')
    await fetchAll()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '선정 취소에 실패했습니다.', 'error')
  } finally {
    cancelling.value = false
  }
}

// 하위 협력사 견적요청 모달
const quoteOpen = ref(false)
const handleQuoteSubmit = async (partners: Partner[], suggestedDeliveryDate: string | null) => {
  if (!order.value) { quoteOpen.value = false; return }
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId: order.value.itId,
        partnerMbNoList: partners.map(p => Number(p.mb_no)),
        suggestedDeliveryDate,
      }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (json.result) {
      showToast('하위 협력사에 견적요청했습니다.', 'success')
      await fetchAll()
    } else {
      showToast(json.message || '견적요청에 실패했습니다.', 'error')
    }
  } finally {
    quoteOpen.value = false
  }
}

// 하위 견적가 표시 — 주화폐 정본(USD$/KRW원) + 부화폐(위안화) 병기
const quotePriceText = (s: { currency?: string | null; priceOriginal?: number | null; price: number | null; subCurrency?: string | null; subPriceOriginal?: number | null }) =>
  moneyWithSub(s.currency, s.priceOriginal, s.price, s.subCurrency, s.subPriceOriginal)
const writeDate = computed(() =>
  order.value?.writeDate ? moment(order.value.writeDate).format('YYYY-MM-DD HH:mm') : ''
)
const fileName = computed(() => resolveFileName(cart.value?.file))
const fileUrl = computed(() => (cart.value?.file ? `${samplepcbUrl}${cart.value.file}` : ''))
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
const quoteFileDownloadUrl = (pathToken: string) => getBomFileDownloadUrl(pathToken)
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
        <h1 class="text-base font-bold text-gray-900 dark:text-white">PCB 마스터딜러 견적</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">PCB</span>
        <span class="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-400">마스터딜러</span>
        <span v-if="order" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
          견적번호 Q{{ order.itId }}
        </span>
        <span v-if="order" class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(order.status)">
          {{ order.status }}
        </span>
        <div class="ml-auto flex items-center gap-2">
          <button
            v-if="editable"
            @click="quoteOpen = true"
            class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium border-teal-200 bg-teal-50 text-teal-600 hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-400 dark:hover:bg-teal-500/20"
          >하위 협력사 견적요청</button>
          <button
            v-if="editable && hasSelection"
            @click="confirmCancelOpen = true"
            class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
          >선정 취소</button>
          <button
            v-if="editable"
            @click="save"
            :disabled="saving"
            class="cursor-pointer rounded-lg border px-4 py-1.5 text-xs font-medium border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20 disabled:opacity-50"
          >{{ saving ? '저장 중...' : '저장' }}</button>
        </div>
      </div>

      <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>
      <div v-else-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
        {{ error }}
      </div>

      <template v-else-if="order">
        <!-- 메타 카드 -->
        <div class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <div class="grid gap-4" style="grid-template-columns: repeat(4, 1fr)">
            <div>
              <div class="text-xs text-gray-500 dark:text-gray-400">접수일</div>
              <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ writeDate || '-' }}</div>
            </div>
            <div>
              <div class="text-xs text-gray-500 dark:text-gray-400">아이템</div>
              <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ cart?.itName || '-' }}</div>
            </div>
            <div>
              <div class="text-xs text-gray-500 dark:text-gray-400">수량</div>
              <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ qtyDisplay || '-' }}</div>
            </div>
            <div>
              <div class="text-xs text-gray-500 dark:text-gray-400">PCB 파일</div>
              <div class="mt-1 text-sm" style="word-break: break-all">
                <a v-if="fileUrl" :href="fileUrl" class="text-indigo-600 hover:underline dark:text-indigo-400" target="_blank" rel="noopener">{{ fileName }}</a>
                <span v-else class="text-gray-900 dark:text-white">-</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 하위 협력사 비교/선정 -->
        <div class="mb-4 rounded-lg border border-violet-200 bg-violet-50/40 dark:border-violet-500/30 dark:bg-violet-500/[0.06]">
          <div class="flex items-center gap-3 border-b border-violet-200/70 px-4 py-3 dark:border-violet-500/20">
            <h2 class="text-sm font-bold text-gray-900 dark:text-white">하위 협력사 비교·선정 + 마진</h2>
            <div class="ml-auto flex items-center gap-4">
              <label class="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                마진
                <input
                  type="number" min="0" step="1"
                  v-model.number="sel.margin"
                  :disabled="!editable"
                  class="w-16 rounded border border-gray-200 px-2 py-1 text-sm text-right dark:border-gray-600 dark:bg-gray-800 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
                %
              </label>
              <span class="text-xs text-gray-500 dark:text-gray-400">
                최종 견적가 <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ finalPriceText }}</span>
              </span>
            </div>
          </div>

          <p class="px-4 pt-3 text-xs text-gray-500 dark:text-gray-400">
            내 하위 협력사 견적 중 하나를 선정하고 마진(%)을 입력하세요. 최종 견적가가 관리자에게 회신됩니다.
          </p>

          <div v-if="subs.length === 0" class="px-4 py-6 text-center text-xs text-amber-600 dark:text-amber-400">
            하위 협력사 견적이 없습니다 — 상단 [하위 협력사 견적요청]으로 요청하세요.
          </div>
          <div v-else class="overflow-x-auto p-4 pt-2">
            <table class="w-full text-xs text-left">
              <thead class="text-[11px] text-gray-400 uppercase border-b border-gray-200 dark:border-gray-700/60">
                <tr>
                  <th class="px-3 py-2 w-12 text-center">선정</th>
                  <th class="px-3 py-2">협력사</th>
                  <th class="px-3 py-2 text-right">견적가</th>
                  <th class="px-3 py-2">예상 배송일</th>
                  <th class="px-3 py-2">상태</th>
                  <th class="px-3 py-2">메모</th>
                  <th class="px-3 py-2">견적서</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 dark:divide-gray-700/60">
                <tr
                  v-for="s in subs"
                  :key="s.id"
                  class="transition-colors"
                  :class="[
                    (editable && isQuoted(s)) ? 'cursor-pointer' : 'cursor-default',
                    sel.subId === s.id
                      ? 'bg-indigo-50 dark:bg-indigo-500/15'
                      : ((editable && isQuoted(s)) ? 'hover:bg-gray-50 dark:hover:bg-gray-800/40' : ''),
                  ]"
                  @click="pick(s)"
                >
                  <td class="px-3 py-2 text-center align-middle">
                    <span
                      class="inline-flex h-4 w-4 items-center justify-center rounded-full border align-middle"
                      :class="sel.subId === s.id
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-gray-300 dark:border-gray-500'"
                    >
                      <svg v-if="sel.subId === s.id" class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="4"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg>
                    </span>
                  </td>
                  <td class="px-3 py-2 text-gray-800 dark:text-gray-100">{{ s.partnerCompanyName || s.partnerName || s.partnerMbNo }}</td>
                  <td class="px-3 py-2 text-right font-medium text-gray-900 dark:text-white">{{ quotePriceText(s) }}</td>
                  <td class="px-3 py-2 text-gray-700 dark:text-gray-300">
                    <template v-if="fmtDate(s.quotedDeliveryDate)">
                      <span :class="subIsPast(s) ? 'text-gray-400 line-through' : ''">{{ fmtDate(s.quotedDeliveryDate) }}</span>
                      <span v-if="subIsPast(s)" class="ml-1" title="이미 지난 예상일 — 신뢰도 낮음">⚠️</span>
                      <span v-if="subIsEarliest(s)" class="ml-1 rounded bg-sky-100 px-1 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">가장 빠름</span>
                      <span v-if="subDateChanged(s)" class="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" title="요청일과 다르게 회신">변경됨</span>
                      <div v-if="subDateChanged(s)" class="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">요청 {{ fmtDate(s.suggestedDeliveryDate) }} → 회신 {{ fmtDate(s.quotedDeliveryDate) }} ({{ subDateDiffDays(s) > 0 ? '+' : '' }}{{ subDateDiffDays(s) }}일)</div>
                    </template>
                    <span v-else-if="fmtDate(s.suggestedDeliveryDate)" class="text-[11px] text-gray-400">요청 {{ fmtDate(s.suggestedDeliveryDate) }} · 미회신</span>
                    <span v-else class="text-gray-400">-</span>
                  </td>
                  <td class="px-3 py-2">
                    <span class="inline-block rounded-full px-2 py-0.5 text-[11px] font-medium" :class="statusStyle(s.status)">{{ s.status }}</span>
                  </td>
                  <td class="px-3 py-2 text-gray-600 dark:text-gray-300" style="word-break: break-word">{{ s.memo || '-' }}</td>
                  <td class="px-3 py-2">
                    <template v-if="s.files && s.files.length">
                      <a
                        v-for="f in s.files"
                        :key="f.id"
                        :href="quoteFileDownloadUrl(f.pathToken)"
                        class="block text-indigo-600 hover:underline dark:text-indigo-400 truncate max-w-[160px]"
                        target="_blank"
                        rel="noopener"
                      >{{ f.originFileName }}</a>
                    </template>
                    <span v-else class="text-gray-400">-</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- PCB 제작사양 -->
        <div class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
          <h2 class="border-b border-gray-200 px-4 py-3 text-sm font-bold text-gray-900 dark:border-gray-700 dark:text-white">PCB 제작사양</h2>
          <div class="grid gap-x-6 gap-y-2 p-4 text-sm" style="grid-template-columns: 1fr 1fr">
            <div v-if="visibleSpecRows.length === 0" style="grid-column: span 2" class="text-center text-gray-400 py-6">표시할 스펙이 없습니다.</div>
            <div v-for="row in visibleSpecRows" :key="row.label" class="flex gap-3 border-b border-gray-100 pb-2 dark:border-gray-800">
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

    <PartnerQuoteModal
      :is-open="quoteOpen"
      :samplepcb-url="samplepcbUrl"
      :total-item-count="1"
      :selected-item-count="1"
      :allowed-mb-nos="myPartnerMbNos"
      show-delivery-date
      :default-delivery-date="defaultDeliveryDate"
      @close="quoteOpen = false"
      @submit="handleQuoteSubmit"
    />
    <ConfirmDialog
      :is-open="confirmCancelOpen"
      title="선정 취소"
      message="선정한 하위 협력사와 마진, 관리자에게 회신될 최종 견적가가 모두 해제되고 '협력사 견적요청' 상태로 되돌아갑니다. 하위 협력사 견적은 그대로 남아 다시 선정할 수 있습니다. 계속하시겠습니까?"
      confirm-label="선정 취소"
      variant="danger"
      :submitting="cancelling"
      @close="confirmCancelOpen = false"
      @confirm="cancelSelection"
    />
    <ToastMessage />
  </div>
</template>
