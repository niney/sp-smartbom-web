<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import type { Partner } from '../types/bom'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const { showToast } = useToast()

const partners = ref<Partner[]>([])
const masterDealerIds = ref<Set<number>>(new Set())
const loading = ref(false)
const search = ref('')

// mb_no -> 통화. 견적요청 모달과 동일한 배치조회/토글 로직.
const currencyByMbNo = ref<Record<number, 'KRW' | 'USD'>>({})
const subCurrencyByMbNo = ref<Record<number, string>>({})
const currencySaving = ref<Set<number>>(new Set())
const subCurrencySaving = ref<Set<number>>(new Set())

const isMasterDealer = (mbNo: string | number) => masterDealerIds.value.has(Number(mbNo))
const currencyOf = (mbNo: string | number): 'KRW' | 'USD' => currencyByMbNo.value[Number(mbNo)] ?? 'KRW'
const subCurrencyOf = (mbNo: string | number): string | null => subCurrencyByMbNo.value[Number(mbNo)] ?? null

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return partners.value
  return partners.value.filter(p =>
    (p.mb_2 || '').toLowerCase().includes(q)
    || (p.mb_name || '').toLowerCase().includes(q)
    || (p.mb_email || '').toLowerCase().includes(q))
})
const usdCount = computed(() => partners.value.filter(p => currencyOf(p.mb_no) === 'USD').length)
const cnyCount = computed(() => partners.value.filter(p => subCurrencyOf(p.mb_no) === 'CNY').length)

const fetchCurrencies = async (mbNos: number[]) => {
  if (mbNos.length === 0) return
  const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerCurrencies`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mbNos }),
  })
  const json = await res.json()
  if (json.result && json.data) {
    const map: Record<number, 'KRW' | 'USD'> = {}
    for (const [k, v] of Object.entries(json.data)) map[Number(k)] = v === 'USD' ? 'USD' : 'KRW'
    currencyByMbNo.value = map
  }
}

const fetchSubCurrencies = async (mbNos: number[]) => {
  if (mbNos.length === 0) return
  const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerSubCurrencies`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mbNos }),
  })
  const json = await res.json()
  if (json.result && json.data) {
    const map: Record<number, string> = {}
    for (const [k, v] of Object.entries(json.data)) map[Number(k)] = String(v)
    subCurrencyByMbNo.value = map
  }
}

const fetchPartners = async () => {
  loading.value = true
  try {
    // 협력사 목록은 레거시 PHP — 견적요청 모달과 동일 소스
    const response = await fetch(`${samplepcbUrl}/api/partner?w=rpl`, { method: 'GET', credentials: 'include' })
    const json = await response.json()
    let list: Partner[] = json.result && Array.isArray(json.data) ? json.data : []

    // 마스터딜러는 그누보드 목록(mb_partner_auth>0)에 안 떠서 별도 합침
    try {
      const mdRes = await authFetch(`${searchServerUrl}/api/masterDealerPartners/masterDealers`)
      const mdJson = await mdRes.json()
      if (mdJson.result && Array.isArray(mdJson.data)) {
        const ids = new Set<number>()
        const mapped: Partner[] = mdJson.data.map((m: { mbNo: number; mb2?: string; mbName?: string; mbEmail?: string; mbPartnerAuth?: number; mb14?: string }) => {
          ids.add(Number(m.mbNo))
          return {
            mb_no: String(m.mbNo),
            mb_2: m.mb2 ?? '',
            mb_name: m.mbName ?? '',
            mb_email: m.mbEmail ?? '',
            mb_partner_auth: String(m.mbPartnerAuth ?? 0),
            mb_14: m.mb14 ?? '',
          }
        })
        masterDealerIds.value = ids
        list = [...mapped, ...list.filter(p => !ids.has(Number(p.mb_no)))]
      }
    } catch (e) {
      console.error('마스터딜러 후보 로딩 실패:', e)
    }

    partners.value = list
    const ids = list.map(p => Number(p.mb_no))
    await Promise.all([fetchCurrencies(ids), fetchSubCurrencies(ids)])
  } catch (e) {
    showToast(e instanceof Error ? e.message : '협력사 목록 로딩에 실패했습니다.', 'error')
  } finally {
    loading.value = false
  }
}
onMounted(fetchPartners)

// 주화폐 토글 — KRW ⇄ USD
const toggleCurrency = async (mbNo: string | number) => {
  const id = Number(mbNo)
  if (currencySaving.value.has(id)) return
  const next: 'KRW' | 'USD' = currencyOf(id) === 'USD' ? 'KRW' : 'USD'
  const s = new Set(currencySaving.value); s.add(id); currencySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/currency`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currency: next }),
    })
    const json = await res.json()
    if (json.result) currencyByMbNo.value = { ...currencyByMbNo.value, [id]: next }
    else showToast(json.message || '통화 변경에 실패했습니다.', 'error')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '통화 변경에 실패했습니다.', 'error')
  } finally {
    const s2 = new Set(currencySaving.value); s2.delete(id); currencySaving.value = s2
  }
}

// 부화폐 토글 — 없음 ⇄ CNY
const toggleSubCurrency = async (mbNo: string | number) => {
  const id = Number(mbNo)
  if (subCurrencySaving.value.has(id)) return
  const next = subCurrencyOf(id) === 'CNY' ? '' : 'CNY'
  const s = new Set(subCurrencySaving.value); s.add(id); subCurrencySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/subCurrency`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subCurrency: next }),
    })
    const json = await res.json()
    if (json.result) {
      const map = { ...subCurrencyByMbNo.value }
      if (next) map[id] = next; else delete map[id]
      subCurrencyByMbNo.value = map
    } else showToast(json.message || '부화폐 변경에 실패했습니다.', 'error')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '부화폐 변경에 실패했습니다.', 'error')
  } finally {
    const s2 = new Set(subCurrencySaving.value); s2.delete(id); subCurrencySaving.value = s2
  }
}
</script>

<template>
  <div class="p-6">
    <div style="max-width: 880px">
      <h1 class="mb-2 text-base font-bold text-gray-900 dark:text-white">협력사 통화</h1>
      <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
        PCB 협력사별 거래 통화를 지정합니다. 주화폐(USD/KRW)는 견적·발주의 정본 통화이고, 부화폐(위안화 CNY)를 추가하면 협력사가 위안화로도 입력할 수 있습니다(정본은 그래도 달러로 환산·저장). 견적요청 모달에서도 동일하게 설정할 수 있습니다.
      </p>

      <div class="mb-3 flex items-center gap-3">
        <input
          v-model="search"
          type="text"
          placeholder="회사명·담당자·이메일 검색"
          class="w-64 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <span class="text-xs text-gray-500 dark:text-gray-400">
          전체 {{ partners.length }} · USD {{ usdCount }} · 부화폐(CNY) {{ cnyCount }}
        </span>
      </div>

      <div class="rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <div v-if="loading" class="py-10 text-center text-gray-400">로딩 중...</div>
        <template v-else>
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-gray-200 text-left text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                <th class="px-4 py-2 font-medium">협력사</th>
                <th class="px-4 py-2 font-medium">담당자 · 이메일</th>
                <th class="px-4 py-2 font-medium w-40 text-center">주화폐</th>
                <th class="px-4 py-2 font-medium w-40 text-center">부화폐</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in filtered" :key="p.mb_no" class="border-b border-gray-100 last:border-b-0 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-white/5">
                <td class="px-4 py-2 text-gray-900 dark:text-white">
                  <div class="flex items-center gap-1.5">
                    <span class="font-medium">{{ p.mb_2 || p.mb_name || p.mb_no }}</span>
                    <span
                      v-if="isMasterDealer(p.mb_no)"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
                    >마스터딜러</span>
                    <span
                      v-if="p.mb_14"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300"
                    >{{ p.mb_14 }}</span>
                  </div>
                </td>
                <td class="px-4 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                  {{ p.mb_name }}<span v-if="p.mb_email"> · {{ p.mb_email }}</span>
                </td>
                <td class="px-4 py-2 text-center">
                  <button
                    type="button"
                    class="rounded px-2 py-1 text-xs font-semibold transition-colors disabled:opacity-50"
                    :class="currencyOf(p.mb_no) === 'USD'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'bg-gray-200 text-gray-600 dark:bg-gray-600/40 dark:text-gray-300'"
                    :disabled="currencySaving.has(Number(p.mb_no))"
                    :title="currencyOf(p.mb_no) === 'USD' ? '외국 협력사(USD) — 클릭 시 KRW로 변경' : '국내 협력사(KRW) — 클릭 시 USD로 변경'"
                    @click="toggleCurrency(p.mb_no)"
                  >{{ currencyOf(p.mb_no) === 'USD' ? 'USD $' : 'KRW ₩' }}</button>
                </td>
                <td class="px-4 py-2 text-center">
                  <button
                    type="button"
                    class="rounded px-2 py-1 text-xs font-semibold transition-colors disabled:opacity-50"
                    :class="subCurrencyOf(p.mb_no) === 'CNY'
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-gray-100 text-gray-400 dark:bg-gray-700/40 dark:text-gray-500'"
                    :disabled="subCurrencySaving.has(Number(p.mb_no))"
                    :title="subCurrencyOf(p.mb_no) === 'CNY' ? '부화폐 위안화(¥) — 클릭 시 해제' : '부화폐 없음 — 클릭 시 위안화(¥) 추가'"
                    @click="toggleSubCurrency(p.mb_no)"
                  >{{ subCurrencyOf(p.mb_no) === 'CNY' ? '부 ¥ CNY' : '부 ―' }}</button>
                </td>
              </tr>
              <tr v-if="filtered.length === 0">
                <td colspan="4" class="px-4 py-10 text-center text-sm text-gray-400">
                  {{ search ? '검색 결과가 없습니다.' : '협력사가 없습니다.' }}
                </td>
              </tr>
            </tbody>
          </table>
        </template>
      </div>
    </div>
    <ToastMessage />
  </div>
</template>
