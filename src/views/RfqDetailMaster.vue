<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import type { SelectOption } from '../components/ui/SelectBox.vue'
import type { EstimateDetail, EstimateDetailResponse, EstimateDetailListResponse } from './RfqHistory.types'
import type { Partner } from '../types/bom'

const statusOptions: SelectOption[] = [
  { value: '협력사 견적접수', label: '협력사 견적접수' },
  { value: '협력사 견적완료', label: '협력사 견적완료' },
]

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const { showToast } = useToast()

// route.params.id = 마스터딜러 자기 PED id (관리자가 마스터딜러에게 보낸 견적요청)
const id = route.params.id as string

const detail = ref<EstimateDetail | null>(null)     // 마스터딜러 자기 견적(관리자 요청)
const subDocs = ref<EstimateDetail[]>([])            // 하위 협력사 견적들(parent=나)
const myPartnerMbNos = ref<number[]>([])
const loading = ref(false)
const saving = ref(false)

// 선정 상태: estimateItemId → { subPeiId, margin }
const sel = ref<Record<number, { subPeiId: number | null; margin: number }>>({})

const fetchAll = async () => {
  loading.value = true
  try {
    const [dRes, sRes, pRes] = await Promise.all([
      authFetch(`${searchServerUrl}/api/spPartnerEstimates/partnerEstimateDocuments/${id}`),
      authFetch(`${searchServerUrl}/api/spPartnerEstimates/masterDealer/${id}/subs`),
      authFetch(`${searchServerUrl}/api/masterDealerPartners/myPartners`),
    ])
    const dJson: EstimateDetailResponse = await dRes.json()
    const sJson: EstimateDetailListResponse = await sRes.json()
    const pJson = await pRes.json()
    detail.value = dJson.result ? dJson.data : null
    subDocs.value = sJson.result ? (sJson.data || []) : []
    myPartnerMbNos.value = pJson.result ? (pJson.data || []) : []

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

// 특정 견적항목에 대한 하위 협력사 후보 견적
const candidatesOf = (eid: number) => {
  const out: { partnerName: string | null; subPeiId: number; unitPrice: number | null; qty: number | null }[] = []
  for (const doc of subDocs.value) {
    for (const it of doc.items) {
      if (it.estimateItemId === eid && it.partnerEstimateItemId) {
        out.push({
          partnerName: doc.partnerName,
          subPeiId: it.partnerEstimateItemId,
          unitPrice: it.partnerSelectedPrice?.unitPrice ?? null,
          qty: it.partnerSelectedPrice?.qty ?? it.qty ?? null,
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

// 하위 협력사 견적요청 모달
const quoteOpen = ref(false)
const itemCount = computed(() => detail.value?.items?.length || 0)

const handleQuoteSubmit = async (partners: Partner[]) => {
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

onMounted(fetchAll)
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="mb-5 flex items-center gap-3">
      <button @click="router.back()" class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700">
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">마스터딜러 견적 — {{ detail?.itName || detail?.itId || '' }}</h1>
      <span class="text-[11px] font-medium px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">하위 협력사 비교·선정 + 마진</span>
      <div class="ml-auto flex items-center gap-2">
        <SelectBox
          v-if="detail"
          :options="statusOptions"
          :model-value="detail.status"
          placeholder="상태 선택"
          show-empty-option
          empty-option-label="상태 없음"
          auto-width
          @update:model-value="handleStatusChange"
        />
        <button
          @click="quoteOpen = true"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium border-teal-200 bg-teal-50 text-teal-600 hover:bg-teal-100 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-400 dark:hover:bg-teal-500/20"
        >하위 협력사 견적요청</button>
        <button
          @click="save"
          :disabled="saving"
          class="cursor-pointer rounded-lg border px-4 py-1.5 text-xs font-medium border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20 disabled:opacity-50"
        >{{ saving ? '저장 중...' : '저장' }}</button>
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>
    <div v-else-if="!detail" class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <template v-else>
      <p class="text-xs text-gray-500 dark:text-gray-400 mb-3">
        관리자가 요청한 항목별로, 내 하위 협력사 견적 중 하나를 선정하고 마진(%)을 입력하세요. 최종 단가가 관리자에게 회신됩니다.
      </p>
      <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
        <table class="w-full text-sm text-left">
          <thead class="bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">
            <tr class="text-xs text-gray-400 uppercase">
              <th class="px-4 py-2.5">제품명</th>
              <th class="px-4 py-2.5 w-16 text-right">수량</th>
              <th class="px-4 py-2.5">하위 협력사 견적 (선정)</th>
              <th class="px-4 py-2.5 w-24 text-right">마진(%)</th>
              <th class="px-4 py-2.5 w-28 text-right">최종 단가</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr v-for="it in detail.items" :key="it.estimateItemId" class="hover:bg-gray-50 dark:hover:bg-gray-800/40">
              <td class="px-4 py-3 text-gray-900 font-medium dark:text-white">{{ it.partName || '-' }}</td>
              <td class="px-4 py-3 text-right text-gray-600 dark:text-gray-300">{{ it.qty ?? '-' }}</td>
              <td class="px-4 py-3">
                <div v-if="candidatesOf(it.estimateItemId).length === 0" class="text-xs text-gray-400">하위 협력사 견적 없음 — 견적요청 필요</div>
                <div v-else class="flex flex-wrap gap-2">
                  <label
                    v-for="c in candidatesOf(it.estimateItemId)"
                    :key="c.subPeiId"
                    class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 cursor-pointer text-xs transition-colors"
                    :class="sel[it.estimateItemId]?.subPeiId === c.subPeiId
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-500 dark:bg-indigo-500'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-indigo-500/60'"
                  >
                    <input type="radio" :name="`sel-${it.estimateItemId}`" :value="c.subPeiId" v-model="sel[it.estimateItemId].subPeiId" class="sr-only" />
                    <svg
                      v-if="sel[it.estimateItemId]?.subPeiId === c.subPeiId"
                      class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="3"
                    >
                      <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    <span
                      v-else
                      class="inline-block w-3 h-3 shrink-0 rounded-full border border-gray-300 dark:border-gray-500"
                    ></span>
                    <span>{{ c.partnerName || '-' }}</span>
                    <span :class="sel[it.estimateItemId]?.subPeiId === c.subPeiId ? 'text-indigo-100' : 'text-gray-500 dark:text-gray-400'">{{ fmt(c.unitPrice) }}</span>
                  </label>
                </div>
              </td>
              <td class="px-4 py-3 text-right">
                <input
                  type="number" min="0" step="1"
                  v-model.number="sel[it.estimateItemId].margin"
                  class="w-20 rounded border border-gray-200 px-2 py-1 text-sm text-right dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
              </td>
              <td class="px-4 py-3 text-right font-medium text-gray-900 dark:text-white">{{ fmt(finalUnit(it.estimateItemId)) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <PartnerQuoteModal
      :is-open="quoteOpen"
      :samplepcb-url="samplepcbUrl"
      :total-item-count="itemCount"
      :selected-item-count="itemCount"
      :allowed-mb-nos="myPartnerMbNos"
      @close="quoteOpen = false"
      @submit="handleQuoteSubmit"
    />
    <ToastMessage />
  </div>
</template>
