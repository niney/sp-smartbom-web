<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import type { Partner } from '../types/bom'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const { showToast } = useToast()

interface MasterDealer {
  mbNo: number
  mbName: string | null
  mbEmail: string | null
  mb2: string | null
  mb14: string | null
}
interface Mapping {
  id: number
  masterDealerMbNo: number
  partnerMbNo: number
  settlementCurrency?: string | null // MD↔이 협력사 링크 결제통화 (NULL=기본 USD)
}

const SETTLE_OPTIONS = ['USD', 'CNY', 'KRW']

const masterDealers = ref<MasterDealer[]>([])
const partners = ref<Partner[]>([])
const mappings = ref<Mapping[]>([])
const selected = ref<MasterDealer | null>(null)
const loading = ref(false)
const busy = ref(false)
const q = ref('')

// 협력사 mb_no → Partner 매핑
const partnerByNo = computed(() => {
  const m = new Map<number, Partner>()
  for (const p of partners.value) m.set(Number(p.mb_no), p)
  return m
})

// 선택된 마스터딜러의 소속 협력사(매핑 + 협력사정보)
const assigned = computed(() =>
  mappings.value.map(mp => ({ mapping: mp, partner: partnerByNo.value.get(mp.partnerMbNo) ?? null })),
)
const assignedNoSet = computed(() => new Set(mappings.value.map(m => m.partnerMbNo)))

// 미소속 협력사 후보(검색 필터)
const candidates = computed(() => {
  const kw = q.value.trim().toLowerCase()
  return partners.value
    .filter(p => !assignedNoSet.value.has(Number(p.mb_no)))
    .filter(p => !kw || `${p.mb_2} ${p.mb_name} ${p.mb_email}`.toLowerCase().includes(kw))
})

const fetchMasterDealers = async () => {
  const res = await authFetch(`${searchServerUrl}/api/masterDealerPartners/masterDealers`)
  const json = await res.json()
  masterDealers.value = json.result ? (json.data || []) : []
}

const fetchPartners = async () => {
  try {
    const res = await fetch(`${samplepcbUrl}/api/partner?w=rpl`, { credentials: 'include' })
    const json = await res.json()
    partners.value = json.result && Array.isArray(json.data) ? json.data : []
  } catch (e) {
    console.error('협력사 목록 로딩 실패:', e)
  }
}

const fetchMappings = async (mbNo: number) => {
  const res = await authFetch(`${searchServerUrl}/api/masterDealerPartners?masterDealerMbNo=${mbNo}`)
  const json = await res.json()
  mappings.value = json.result ? (json.data || []) : []
}

const selectDealer = async (d: MasterDealer) => {
  selected.value = d
  q.value = ''
  await fetchMappings(d.mbNo)
}

const addPartner = async (p: Partner) => {
  if (!selected.value || busy.value) return
  busy.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/masterDealerPartners`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterDealerMbNo: selected.value.mbNo, partnerMbNo: Number(p.mb_no) }),
    })
    const json = await res.json()
    if (json.result) {
      await fetchMappings(selected.value.mbNo)
      showToast(`${p.mb_2 || p.mb_name} 소속 추가`, 'success')
    } else {
      showToast('추가에 실패했습니다.', 'error')
    }
  } finally {
    busy.value = false
  }
}

const removeMapping = async (id: number) => {
  if (!selected.value || busy.value) return
  busy.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/masterDealerPartners/${id}`, { method: 'DELETE' })
    const json = await res.json()
    if (json.result) {
      await fetchMappings(selected.value.mbNo)
      showToast('소속 해제', 'success')
    } else {
      showToast('해제에 실패했습니다.', 'error')
    }
  } finally {
    busy.value = false
  }
}

// MD↔하위 협력사 링크 결제통화 (NULL=기본 USD)
const settleSaving = ref<Set<number>>(new Set())
const settleOf = (m: Mapping): string => m.settlementCurrency || 'USD'
const setSettlement = async (m: Mapping, ccy: string) => {
  if (settleSaving.value.has(m.id) || settleOf(m) === ccy) return
  const s = new Set(settleSaving.value); s.add(m.id); settleSaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/masterDealerPartners/${m.id}/currency`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currency: ccy }),
    })
    const json = await res.json()
    if (json.result) {
      mappings.value = mappings.value.map(mp => mp.id === m.id ? { ...mp, settlementCurrency: ccy } : mp)
    } else {
      showToast(json.message || '결제통화 변경에 실패했습니다.', 'error')
    }
  } catch (e) {
    showToast(e instanceof Error ? e.message : '결제통화 변경에 실패했습니다.', 'error')
  } finally {
    const s2 = new Set(settleSaving.value); s2.delete(m.id); settleSaving.value = s2
  }
}

const ccyActiveClass = (c: string): string =>
  c === 'USD' ? 'bg-emerald-500 text-white' : c === 'CNY' ? 'bg-amber-500 text-white' : 'bg-indigo-500 text-white'
const settleInactiveClass = 'bg-white text-gray-500 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-white/5'

onMounted(async () => {
  loading.value = true
  try {
    await Promise.all([fetchMasterDealers(), fetchPartners()])
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="p-6">
    <div class="flex items-center gap-2 mb-1">
      <font-awesome-icon icon="sitemap" class="h-5 w-5 text-indigo-500" />
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">마스터딜러 소속 관리</h1>
    </div>
    <p class="text-xs text-gray-500 dark:text-gray-400 mb-5">마스터딜러를 선택하고 하위 협력사를 지정/해제합니다. 마스터딜러는 자기 하위 협력사에게만 견적/발주를 재요청할 수 있습니다.</p>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>

    <div v-else class="flex gap-4 items-start">
      <!-- 좌: 마스터딜러 목록 -->
      <div class="w-[320px] shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900/40">
        <div class="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/40 border-b border-gray-200 dark:border-gray-700">
          마스터딜러 {{ masterDealers.length }}명
        </div>
        <div v-if="masterDealers.length === 0" class="px-4 py-10 text-center text-sm text-gray-400">
          마스터딜러가 없습니다.<br><span class="text-xs">(g5_member.mb_1 = 'MASTER_DEALER')</span>
        </div>
        <ul v-else class="max-h-[calc(100vh-260px)] overflow-auto divide-y divide-gray-100 dark:divide-gray-700/60">
          <li
            v-for="d in masterDealers"
            :key="d.mbNo"
            class="px-3 py-2.5 cursor-pointer transition-colors"
            :class="selected?.mbNo === d.mbNo ? 'bg-indigo-50 dark:bg-indigo-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'"
            @click="selectDealer(d)"
          >
            <div class="text-sm font-medium text-gray-900 dark:text-white truncate">{{ d.mb2 || d.mbName || `mb_no ${d.mbNo}` }}</div>
            <div class="text-[11px] text-gray-500 dark:text-gray-400 truncate">{{ d.mbName }} · {{ d.mbEmail || '-' }}</div>
          </li>
        </ul>
      </div>

      <!-- 우: 소속 협력사 관리 -->
      <div class="flex-1 min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-5">
        <div v-if="!selected" class="py-20 text-center text-sm text-gray-400">← 왼쪽에서 마스터딜러를 선택하세요.</div>
        <template v-else>
          <div class="mb-4">
            <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ selected.mb2 || selected.mbName }}</span>
            <span class="ml-2 text-xs text-gray-500 dark:text-gray-400">의 하위 협력사</span>
          </div>

          <!-- 소속된 협력사 -->
          <div class="mb-5">
            <div class="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">소속 협력사 {{ assigned.length }}곳</div>
            <div v-if="assigned.length === 0" class="text-sm text-gray-400 py-3">아직 지정된 협력사가 없습니다.</div>
            <div v-else class="flex flex-wrap gap-2">
              <div
                v-for="a in assigned"
                :key="a.mapping.id"
                class="inline-flex flex-col gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10"
              >
                <div class="flex items-center gap-2">
                  <span class="text-gray-800 dark:text-gray-200">{{ a.partner?.mb_2 || a.partner?.mb_name || `mb_no ${a.mapping.partnerMbNo}` }}</span>
                  <button
                    class="ml-auto text-gray-400 hover:text-red-500 cursor-pointer disabled:opacity-40"
                    :disabled="busy"
                    @click="removeMapping(a.mapping.id)"
                    title="소속 해제"
                  >✕</button>
                </div>
                <div class="flex items-center gap-1.5">
                  <span class="text-[10px] text-gray-500 dark:text-gray-400">결제</span>
                  <div class="inline-flex overflow-hidden rounded border border-gray-300 dark:border-gray-600">
                    <button
                      v-for="c in SETTLE_OPTIONS"
                      :key="c"
                      type="button"
                      class="px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                      :class="settleOf(a.mapping) === c ? ccyActiveClass(c) : settleInactiveClass"
                      :disabled="settleSaving.has(a.mapping.id)"
                      @click="setSettlement(a.mapping, c)"
                    >{{ c }}</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 협력사 추가 -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">협력사 추가</div>
              <input
                v-model="q"
                type="text"
                placeholder="협력사 검색"
                class="rounded-lg border border-gray-200 px-3 py-1 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white w-48"
              />
            </div>
            <div class="rounded-lg border border-gray-200 dark:border-gray-700 max-h-72 overflow-auto divide-y divide-gray-100 dark:divide-gray-700/60">
              <div v-if="candidates.length === 0" class="px-4 py-6 text-center text-sm text-gray-400">추가할 협력사가 없습니다.</div>
              <div
                v-for="p in candidates"
                :key="p.mb_no"
                class="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800/40"
              >
                <div class="flex-1 min-w-0">
                  <div class="text-sm text-gray-900 dark:text-white truncate">{{ p.mb_2 || p.mb_name }}</div>
                  <div class="text-[11px] text-gray-500 dark:text-gray-400 truncate">{{ p.mb_name }} · {{ p.mb_email }}<span v-if="p.mb_14" class="ml-1 px-1 rounded bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300">{{ p.mb_14 }}</span></div>
                </div>
                <button
                  class="text-xs px-2.5 py-1 rounded border border-indigo-300 text-indigo-600 hover:bg-indigo-50 cursor-pointer disabled:opacity-40 dark:border-indigo-500/40 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
                  :disabled="busy"
                  @click="addPartner(p)"
                >추가</button>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
    <ToastMessage />
  </div>
</template>
