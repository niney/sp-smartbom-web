<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ConfirmDialog from '../components/ui/ConfirmDialog.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import type { SelectOption } from '../components/ui/SelectBox.vue'
import type { EstimateDetail, EstimateDetailResponse, EstimateDetailListResponse } from './RfqHistory.types'
import type { Partner } from '../types/bom'

const statusOptions: SelectOption[] = [
  { value: '협력사 견적접수', label: '협력사 견적접수' },
  { value: '협력사 견적완료', label: '협력사 견적완료' },
]

// readonly: 관리자가 마스터딜러 PED 진입 시 — 보기만, 편집/저장/요청 불가
const props = withDefaults(defineProps<{ pedId?: string; readonly?: boolean }>(), {
  readonly: false,
})

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const { showToast } = useToast()

// pedId prop 우선, 없으면 route.params.id (마스터딜러 자기 PED id)
const id = props.pedId ?? (route.params.id as string)

const detail = ref<EstimateDetail | null>(null)     // 마스터딜러 자기 견적(관리자 요청)
const subDocs = ref<EstimateDetail[]>([])            // 하위 협력사 견적들(parent=나)
const myPartnerMbNos = ref<number[]>([])
const loading = ref(false)
const saving = ref(false)
const cancelling = ref(false)
const confirmCancelOpen = ref(false)

// 선정 상태: estimateItemId → { subPeiId, margin }
const sel = ref<Record<number, { subPeiId: number | null; margin: number }>>({})

// 저장된(박제된) 선정이 하나라도 있는지 — 취소 가능 여부 판단
const hasSelection = computed(() =>
  (detail.value?.items || []).some(it => it.selectedSubPartnerEstimateItemId != null)
)

const fetchAll = async () => {
  loading.value = true
  try {
    // readonly(관리자 보기)에선 마스터딜러 본인 전용 API(myPartners) 호출 생략
    const calls: Promise<Response>[] = [
      authFetch(`${searchServerUrl}/api/spPartnerEstimates/partnerEstimateDocuments/${id}`),
      authFetch(`${searchServerUrl}/api/spPartnerEstimates/masterDealer/${id}/subs`),
    ]
    if (!props.readonly) {
      calls.push(authFetch(`${searchServerUrl}/api/masterDealerPartners/myPartners`))
    }
    const [dRes, sRes, pRes] = await Promise.all(calls)
    const dJson: EstimateDetailResponse = await dRes.json()
    const sJson: EstimateDetailListResponse = await sRes.json()
    detail.value = dJson.result ? dJson.data : null
    subDocs.value = sJson.result ? (sJson.data || []) : []
    if (pRes) {
      const pJson = await pRes.json()
      myPartnerMbNos.value = pJson.result ? (pJson.data || []) : []
    }

    // 저장된 선정/마진 복원
    const init: Record<number, { subPeiId: number | null; margin: number }> = {}
    for (const it of detail.value?.items || []) {
      init[it.estimateItemId] = {
        subPeiId: it.selectedSubPartnerEstimateItemId ?? null,
        margin: it.marginRate ?? 0,
      }
    }
    sel.value = init
  } catch (e) {
    console.error('Failed to fetch master-dealer detail:', e)
    showToast('데이터를 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

interface SubCandidate {
  partnerName: string | null
  subPeiId: number
  unitPrice: number | null
  qty: number | null
  stock: number | null
  moq: number | null
  pkg: string | null
  breakQuantity: number | null
  dateCode: string | null
  deliveryDate: string | null
}

// 특정 견적항목에 대한 하위 협력사 후보 견적(전체 조건 비교용)
const candidatesOf = (eid: number): SubCandidate[] => {
  const out: SubCandidate[] = []
  for (const doc of subDocs.value) {
    for (const it of doc.items) {
      if (it.estimateItemId === eid && it.partnerEstimateItemId) {
        const sp = it.partnerSelectedPrice
        out.push({
          partnerName: doc.partnerName,
          subPeiId: it.partnerEstimateItemId,
          unitPrice: sp?.unitPrice ?? null,
          qty: sp?.qty ?? it.qty ?? null,
          stock: sp?.stock ?? null,
          moq: sp?.moq ?? null,
          pkg: sp?.pkg ?? null,
          breakQuantity: sp?.breakQuantity ?? null,
          dateCode: it.partnerDateCode ?? null,
          deliveryDate: it.partnerDeliveryDate ?? null,
        })
      }
    }
  }
  return out
}

// 최종 단가(선정 단가 × (1+마진))
const finalUnit = (eid: number): number | null => {
  const s = sel.value[eid]
  if (!s?.subPeiId) return null
  const cand = candidatesOf(eid).find(c => c.subPeiId === s.subPeiId)
  if (!cand?.unitPrice) return null
  return Math.round(cand.unitPrice * (1 + (s.margin || 0) / 100))
}

const fmt = (n: number | null | undefined) => (n == null ? '-' : n.toLocaleString() + '원')
const fmtNum = (n: number | null | undefined) => (n == null ? '-' : n.toLocaleString())
const fmtDate = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : '-')

// 행 선택 토글 (readonly에선 무시)
const pick = (eid: number, subPeiId: number) => {
  if (props.readonly) return
  if (sel.value[eid]) sel.value[eid].subPeiId = subPeiId
}

// 하위 협력사 견적요청 모달
const quoteOpen = ref(false)
const itemCount = computed(() => detail.value?.items?.length || 0)

const handleQuoteSubmit = async (partners: Partner[]) => {
  if (props.readonly) { quoteOpen.value = false; return }
  const items = detail.value?.items || []
  if (items.length === 0) { quoteOpen.value = false; return }
  const body: { estimateItemId: number; mbNo: number }[] = []
  for (const p of partners) for (const it of items) body.push({ estimateItemId: it.estimateItemId, mbNo: Number(p.mb_no) })
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    if (json.result) {
      showToast(`${partners.length}개 하위 협력사에 견적요청했습니다`, 'success')
      await fetchAll()
    } else {
      showToast('견적요청에 실패했습니다', 'error')
    }
  } finally {
    quoteOpen.value = false
  }
}

// 상태 변경 (관리자에게 회신 완료 등)
const handleStatusChange = async (newStatus: string) => {
  if (props.readonly) return
  if (!detail.value) return
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/partnerEstimateDocuments/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mbNo: detail.value.mbNo, status: newStatus }),
    })
    const json = await res.json()
    if (json.result) {
      detail.value.status = newStatus
      showToast('상태가 변경되었습니다.', 'success')
    } else {
      showToast('상태 변경에 실패했습니다.', 'error')
    }
  } catch (e) {
    console.error('Failed to update status:', e)
    showToast('상태 변경에 실패했습니다.', 'error')
  }
}

const save = async () => {
  if (props.readonly) return
  if (!detail.value || saving.value) return
  saving.value = true
  try {
    const payload = Object.entries(sel.value).map(([eid, s]) => ({
      estimateItemId: Number(eid),
      subPartnerEstimateItemId: s.subPeiId,
      marginRate: s.margin || 0,
    }))
    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/masterDealer/${id}/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (json.result) {
      showToast('선정/마진을 저장했습니다', 'success')
      await fetchAll()
    } else {
      showToast('저장에 실패했습니다', 'error')
    }
  } finally {
    saving.value = false
  }
}

// 선정 취소 — 전 항목의 선정 하위/마진을 일괄 해제(null)한다. 하위 협력사 견적은 그대로 남는다.
const cancelSelection = async () => {
  if (props.readonly || cancelling.value || !detail.value) return
  cancelling.value = true
  try {
    const payload = (detail.value.items || []).map(it => ({
      estimateItemId: it.estimateItemId,
      subPartnerEstimateItemId: null,
      marginRate: 0,
    }))
    const res = await authFetch(`${searchServerUrl}/api/spPartnerEstimates/masterDealer/${id}/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (json.result) {
      confirmCancelOpen.value = false
      showToast('선정을 취소했습니다', 'success')
      await fetchAll()
    } else {
      showToast('선정 취소에 실패했습니다', 'error')
    }
  } finally {
    cancelling.value = false
  }
}

onMounted(fetchAll)
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="mb-5 flex items-center gap-3">
      <button @click="router.back()" class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700">
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">
        {{ readonly ? '마스터딜러 협력사 견적 (보기)' : '마스터딜러 견적' }} — {{ detail?.itName || detail?.itId || '' }}
      </h1>
      <span
        v-if="readonly"
        class="text-[11px] font-medium px-2 py-1 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
      >읽기 전용 · 하위 진행 상태</span>
      <span
        v-else
        class="text-[11px] font-medium px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
      >하위 협력사 비교·선정 + 마진</span>
      <div class="ml-auto flex items-center gap-2">
        <SelectBox
          v-if="detail && !readonly"
          :options="statusOptions"
          :model-value="detail.status"
          placeholder="상태 선택"
          show-empty-option
          empty-option-label="상태 없음"
          auto-width
          @update:model-value="handleStatusChange"
        />
        <span
          v-else-if="detail && readonly"
          class="rounded-lg border border-gray-200 dark:border-gray-600 px-3 py-1.5 text-xs text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/60"
        >{{ detail.status || '상태 없음' }}</span>
        <button
          v-if="!readonly"
          @click="quoteOpen = true"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium border-teal-200 bg-teal-50 text-teal-600 hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-400 dark:hover:bg-teal-500/20"
        >하위 협력사 견적요청</button>
        <button
          v-if="!readonly && hasSelection"
          @click="confirmCancelOpen = true"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400 dark:hover:bg-rose-500/20"
        >선정 취소</button>
        <button
          v-if="!readonly"
          @click="save"
          :disabled="saving"
          class="cursor-pointer rounded-lg border px-4 py-1.5 text-xs font-medium border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20 disabled:opacity-50"
        >{{ saving ? '저장 중...' : '저장' }}</button>
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>
    <div v-else-if="!detail" class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <template v-else>
      <p v-if="readonly" class="text-xs text-gray-500 dark:text-gray-400 mb-3">
        이 협력사는 마스터딜러입니다. 마스터딜러가 받은 하위 협력사 견적과 선정·마진 상태를 보여줍니다(편집 불가).
      </p>
      <p v-else class="text-xs text-gray-500 dark:text-gray-400 mb-3">
        관리자가 요청한 항목별로, 내 하위 협력사 견적 중 하나를 선정하고 마진(%)을 입력하세요. 최종 단가가 관리자에게 회신됩니다.
      </p>
      <div class="space-y-3">
        <div
          v-for="it in detail.items"
          :key="it.estimateItemId"
          class="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900/40"
        >
          <!-- 부품 헤더: 마진 입력 + 최종 단가 -->
          <div class="flex items-center gap-3 px-4 py-2.5 bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-700">
            <span class="font-medium text-gray-900 dark:text-white">{{ it.partName || '-' }}</span>
            <span class="text-[11px] text-gray-400">요청수량 {{ it.qty ?? '-' }}</span>
            <div class="ml-auto flex items-center gap-4">
              <label class="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                마진
                <input
                  type="number" min="0" step="1"
                  v-model.number="sel[it.estimateItemId].margin"
                  :readonly="readonly"
                  :disabled="readonly"
                  class="w-16 rounded border border-gray-200 px-2 py-1 text-sm text-right dark:border-gray-600 dark:bg-gray-800 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
                %
              </label>
              <span class="text-xs text-gray-500 dark:text-gray-400">최종 <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ fmt(finalUnit(it.estimateItemId)) }}</span></span>
            </div>
          </div>

          <!-- 하위 협력사 조건 비교표 -->
          <div v-if="candidatesOf(it.estimateItemId).length === 0" class="px-4 py-4 text-xs text-amber-600 dark:text-amber-400">
            하위 협력사 견적 없음 — 상단 [하위 협력사 견적요청] 필요
          </div>
          <div v-else class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead class="text-[11px] text-gray-400 uppercase border-b border-gray-100 dark:border-gray-700/60">
                <tr>
                  <th class="px-3 py-2 w-12 text-center">선정</th>
                  <th class="px-3 py-2">협력사</th>
                  <th class="px-3 py-2 text-right">단가</th>
                  <th class="px-3 py-2 text-right">수량</th>
                  <th class="px-3 py-2 text-right">재고</th>
                  <th class="px-3 py-2 text-right">MOQ</th>
                  <th class="px-3 py-2">D/C</th>
                  <th class="px-3 py-2">패키지</th>
                  <th class="px-3 py-2">납기일</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 dark:divide-gray-700/60">
                <tr
                  v-for="c in candidatesOf(it.estimateItemId)"
                  :key="c.subPeiId"
                  class="transition-colors"
                  :class="[
                    readonly ? 'cursor-default' : 'cursor-pointer',
                    sel[it.estimateItemId]?.subPeiId === c.subPeiId
                      ? 'bg-indigo-50 dark:bg-indigo-500/15'
                      : (readonly ? '' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'),
                  ]"
                  @click="pick(it.estimateItemId, c.subPeiId)"
                >
                  <td class="px-3 py-2 text-center align-middle">
                    <span
                      class="inline-flex h-4 w-4 items-center justify-center rounded-full border align-middle"
                      :class="sel[it.estimateItemId]?.subPeiId === c.subPeiId
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-gray-300 dark:border-gray-500'"
                    >
                      <svg v-if="sel[it.estimateItemId]?.subPeiId === c.subPeiId" class="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="4"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg>
                    </span>
                  </td>
                  <td class="px-3 py-2 text-gray-800 dark:text-gray-100">{{ c.partnerName || '-' }}</td>
                  <td class="px-3 py-2 text-right font-medium text-gray-900 dark:text-white">{{ fmt(c.unitPrice) }}</td>
                  <td class="px-3 py-2 text-right text-gray-600 dark:text-gray-300">{{ fmtNum(c.qty) }}</td>
                  <td
                    class="px-3 py-2 text-right"
                    :class="(c.stock != null && it.qty != null && c.stock < it.qty) ? 'text-red-500 dark:text-red-400 font-medium' : 'text-gray-600 dark:text-gray-300'"
                  >{{ fmtNum(c.stock) }}</td>
                  <td class="px-3 py-2 text-right text-gray-600 dark:text-gray-300">{{ fmtNum(c.moq) }}</td>
                  <td class="px-3 py-2 text-gray-600 dark:text-gray-300">{{ c.dateCode || '-' }}</td>
                  <td class="px-3 py-2 text-gray-600 dark:text-gray-300">{{ c.pkg || '-' }}</td>
                  <td class="px-3 py-2 text-gray-600 dark:text-gray-300">{{ fmtDate(c.deliveryDate) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>

    <PartnerQuoteModal
      v-if="!readonly"
      :is-open="quoteOpen"
      :samplepcb-url="samplepcbUrl"
      :total-item-count="itemCount"
      :selected-item-count="itemCount"
      :allowed-mb-nos="myPartnerMbNos"
      @close="quoteOpen = false"
      @submit="handleQuoteSubmit"
    />
    <ConfirmDialog
      v-if="!readonly"
      :is-open="confirmCancelOpen"
      title="선정 취소"
      message="모든 항목의 선정 하위 협력사와 마진이 해제됩니다. 하위 협력사 견적은 그대로 남아 다시 선정할 수 있습니다. 계속하시겠습니까?"
      confirm-label="선정 취소"
      variant="danger"
      :submitting="cancelling"
      @close="confirmCancelOpen = false"
      @confirm="cancelSelection"
    />
    <ToastMessage />
  </div>
</template>
