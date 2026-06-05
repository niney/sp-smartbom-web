<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import PurchaseOrderConfirmModal from '../components/bom/PurchaseOrderConfirmModal.vue'
import type { PurchaseOrderGroup, PurchaseOrderGroupSubmit } from '../components/bom/PurchaseOrderConfirmModal.vue'
import { uploadBomFile } from '../services/uploadService'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { showToast } = useToast()

const itId = route.params.itId as string

interface PrepItem {
  estimateItemId: number
  partName: string | null
  qty: number | null
  subMbNo: number | null
  subPartnerName: string | null
  subUnitPrice: number | null
  subSelectedPrice: string | null
}
interface Prep {
  estimateDocumentId: number
  itId: string
  itName: string | null
  items: PrepItem[]
}

const prep = ref<Prep | null>(null)
const loading = ref(false)
const submitting = ref(false)
// 발주 단가(수정 가능): estimateItemId → unitPrice
const editPrice = ref<Record<number, number>>({})

const fetchPrep = async () => {
  loading.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/masterDealer/orderPrep/${itId}`)
    const json = await res.json()
    prep.value = json.result ? json.data : null
    const ep: Record<number, number> = {}
    for (const it of prep.value?.items || []) ep[it.estimateItemId] = it.subUnitPrice ?? 0
    editPrice.value = ep
  } catch (e) {
    console.error('Failed to fetch order prep:', e)
    showToast('발주 준비 정보를 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

// 선정 하위 협력사가 있는 항목만 발주 대상
const orderable = computed(() => (prep.value?.items || []).filter(it => it.subMbNo != null))

const fmt = (n: number | null | undefined) => (n == null ? '-' : n.toLocaleString() + '원')

// selected_price(JSON) 재구성 — 하위 견적가 기반 + 수정 단가
const buildSelectedPrice = (it: PrepItem): string => {
  let base: Record<string, unknown> = { pkg: null, breakQuantity: 0, unitPrice: 0, qty: it.qty ?? 0, moq: 0, stock: 0 }
  if (it.subSelectedPrice) { try { base = JSON.parse(it.subSelectedPrice) } catch { /* keep default */ } }
  return JSON.stringify({ ...base, unitPrice: editPrice.value[it.estimateItemId] ?? it.subUnitPrice ?? 0 })
}

// ─── 발주 ───
const orderConfirmOpen = ref(false)
const pendingGroups = ref<PurchaseOrderGroup[]>([])
const pendingItems = ref<PrepItem[]>([])

const handlePurchaseOrder = () => {
  if (!prep.value) return
  const targets = orderable.value
  if (targets.length === 0) { showToast('견적에서 선정된 하위 협력사가 없습니다', 'error'); return }

  // (estimateDocumentId, subMbNo) 단위 그룹핑
  const groupMap = new Map<string, PurchaseOrderGroup>()
  for (const it of targets) {
    const key = `${prep.value.estimateDocumentId}_${it.subMbNo}`
    const existing = groupMap.get(key)
    if (existing) existing.itemCount += 1
    else groupMap.set(key, { estimateDocumentId: prep.value.estimateDocumentId, mbNo: it.subMbNo!, partnerName: it.subPartnerName || '', itemCount: 1 })
  }
  pendingGroups.value = Array.from(groupMap.values())
  pendingItems.value = targets
  orderConfirmOpen.value = true
}

const handleOrderConfirmSubmit = async (groupSubmits: PurchaseOrderGroupSubmit[]) => {
  if (submitting.value) return
  submitting.value = true
  try {
    const batchBody = pendingItems.value.map(it => ({
      estimateItemId: it.estimateItemId,
      mbNo: it.subMbNo!,
      selectedPrice: buildSelectedPrice(it),
    }))

    const paymentsPayload: { estimateDocumentId: number; mbNo: number; paymentTerms?: string; remittedAt?: string }[] = []
    const filesPayload: { estimateDocumentId: number; mbNo: number; files: unknown[] }[] = []
    const nowIso = new Date().toISOString()

    for (const g of groupSubmits) {
      if (g.paymentTerms || g.remitted) {
        paymentsPayload.push({
          estimateDocumentId: g.estimateDocumentId,
          mbNo: g.mbNo,
          paymentTerms: g.paymentTerms || undefined,
          remittedAt: g.remitted ? nowIso : undefined,
        })
      }
      if (g.file) {
        const uploadRes = await uploadBomFile(g.file)
        if (!uploadRes.result || !uploadRes.data?.length) { showToast('첨부파일 업로드에 실패했습니다', 'error'); return }
        filesPayload.push({ estimateDocumentId: g.estimateDocumentId, mbNo: g.mbNo, files: uploadRes.data })
      }
    }

    const body: { items: typeof batchBody; payments?: typeof paymentsPayload; files?: typeof filesPayload } = { items: batchBody }
    if (paymentsPayload.length > 0) body.payments = paymentsPayload
    if (filesPayload.length > 0) body.files = filesPayload

    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    if (json.result) {
      showToast(`${batchBody.length}건 하위 발주서를 생성했습니다`, 'success')
      orderConfirmOpen.value = false
    } else {
      showToast('발주서 생성에 실패했습니다', 'error')
    }
  } finally {
    submitting.value = false
  }
}

onMounted(fetchPrep)
</script>

<template>
  <div class="p-6">
    <div class="mb-5 flex items-center gap-3">
      <button @click="router.back()" class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700">
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">마스터딜러 발주 — {{ prep?.itName || prep?.itId || '' }}</h1>
      <span class="text-[11px] font-medium px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">하위 협력사 발주</span>
      <button
        @click="handlePurchaseOrder"
        class="ml-auto cursor-pointer rounded-lg border px-4 py-1.5 text-xs font-medium border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-400 dark:hover:bg-blue-500/20"
      >발주</button>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>
    <div v-else-if="!prep" class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <template v-else>
      <p class="text-xs text-gray-500 dark:text-gray-400 mb-3">
        견적 단계에서 선정한 하위 협력사로 발주합니다. 발주 단가는 하위 견적가가 기본이며 수정할 수 있습니다.
      </p>
      <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
        <table class="w-full text-sm text-left">
          <thead class="bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">
            <tr class="text-xs text-gray-400 uppercase">
              <th class="px-4 py-2.5">제품명</th>
              <th class="px-4 py-2.5 w-16 text-right">수량</th>
              <th class="px-4 py-2.5">하위 협력사(견적 선정)</th>
              <th class="px-4 py-2.5 w-32 text-right">발주 단가</th>
              <th class="px-4 py-2.5 w-28 text-right">합계</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr v-for="it in prep.items" :key="it.estimateItemId" class="hover:bg-gray-50 dark:hover:bg-gray-800/40">
              <td class="px-4 py-3 text-gray-900 font-medium dark:text-white">{{ it.partName || '-' }}</td>
              <td class="px-4 py-3 text-right text-gray-600 dark:text-gray-300">{{ it.qty ?? '-' }}</td>
              <td class="px-4 py-3">
                <span v-if="it.subMbNo" class="text-gray-700 dark:text-gray-200">{{ it.subPartnerName || `mb_no ${it.subMbNo}` }}</span>
                <span v-else class="text-xs text-amber-600 dark:text-amber-400">견적 미선정 — 발주 불가</span>
              </td>
              <td class="px-4 py-3 text-right">
                <input
                  v-if="it.subMbNo"
                  type="number" min="0" step="1"
                  v-model.number="editPrice[it.estimateItemId]"
                  class="w-28 rounded border border-gray-200 px-2 py-1 text-sm text-right dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
                <span v-else class="text-gray-400">-</span>
              </td>
              <td class="px-4 py-3 text-right font-medium text-gray-900 dark:text-white">
                {{ it.subMbNo ? fmt((editPrice[it.estimateItemId] || 0) * (it.qty || 0)) : '-' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <PurchaseOrderConfirmModal
      :is-open="orderConfirmOpen"
      :groups="pendingGroups"
      :submitting="submitting"
      @close="orderConfirmOpen = false"
      @submit="handleOrderConfirmSubmit"
    />
    <ToastMessage />
  </div>
</template>
