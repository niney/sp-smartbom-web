<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import type { Partner } from '../types/bom'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
const { showToast } = useToast()

type Ccy = 'KRW' | 'USD' | 'CNY'
const CCY_OPTIONS: Ccy[] = ['KRW', 'USD', 'CNY']
const INPUT_OPTIONS: ('' | 'USD' | 'CNY')[] = ['', 'USD', 'CNY']
// 협력사 소재 국가 — 통화 힌트 + 물류 국내/국제 판별용. ''=미지정.
type Country = '' | 'KR' | 'CN'
const COUNTRY_OPTIONS: Country[] = ['', 'KR', 'CN']
const countryLabel = (c: string): string => (c === 'KR' ? '한국' : c === 'CN' ? '중국' : '미지정')

const partners = ref<Partner[]>([])
const masterDealerIds = ref<Set<number>>(new Set())
const loading = ref(false)
const search = ref('')

// mb_no -> 통화. 결제통화(관리자와의 거래)와 입력통화(결제와 다른 통화로 입력 허용).
const currencyByMbNo = ref<Record<number, Ccy>>({})
const subCurrencyByMbNo = ref<Record<number, string>>({})
const countryByMbNo = ref<Record<number, string>>({})
const currencySaving = ref<Set<number>>(new Set())
const subCurrencySaving = ref<Set<number>>(new Set())
const countrySaving = ref<Set<number>>(new Set())

const isMasterDealer = (mbNo: string | number) => masterDealerIds.value.has(Number(mbNo))
const currencyOf = (mbNo: string | number): Ccy => currencyByMbNo.value[Number(mbNo)] ?? 'KRW'
const subCurrencyOf = (mbNo: string | number): string | null => subCurrencyByMbNo.value[Number(mbNo)] ?? null
const countryOf = (mbNo: string | number): string | null => countryByMbNo.value[Number(mbNo)] ?? null

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return partners.value
  return partners.value.filter(p =>
    (p.mb_2 || '').toLowerCase().includes(q)
    || (p.mb_name || '').toLowerCase().includes(q)
    || (p.mb_email || '').toLowerCase().includes(q))
})
const usdCount = computed(() => partners.value.filter(p => currencyOf(p.mb_no) === 'USD').length)
const cnyCount = computed(() => partners.value.filter(p => currencyOf(p.mb_no) === 'CNY').length)
const inputCount = computed(() => partners.value.filter(p => subCurrencyOf(p.mb_no)).length)
const krCount = computed(() => partners.value.filter(p => countryOf(p.mb_no) === 'KR').length)
const cnCount = computed(() => partners.value.filter(p => countryOf(p.mb_no) === 'CN').length)

const fetchCurrencies = async (mbNos: number[]) => {
  if (mbNos.length === 0) return
  const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerCurrencies`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mbNos }),
  })
  const json = await res.json()
  if (json.result && json.data) {
    const map: Record<number, Ccy> = {}
    for (const [k, v] of Object.entries(json.data)) {
      map[Number(k)] = (v === 'USD' || v === 'CNY') ? v : 'KRW'
    }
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

const fetchCountries = async (mbNos: number[]) => {
  if (mbNos.length === 0) return
  const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerCountries`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mbNos }),
  })
  const json = await res.json()
  if (json.result && json.data) {
    const map: Record<number, string> = {}
    for (const [k, v] of Object.entries(json.data)) map[Number(k)] = String(v)
    countryByMbNo.value = map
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
    await Promise.all([fetchCurrencies(ids), fetchSubCurrencies(ids), fetchCountries(ids)])
  } catch (e) {
    showToast(e instanceof Error ? e.message : '협력사 목록 로딩에 실패했습니다.', 'error')
  } finally {
    loading.value = false
  }
}
onMounted(fetchPartners)

// 관리자와의 결제 통화 설정 (KRW/USD/CNY)
const setCurrency = async (mbNo: string | number, ccy: Ccy) => {
  const id = Number(mbNo)
  if (currencySaving.value.has(id) || currencyOf(id) === ccy) return
  const s = new Set(currencySaving.value); s.add(id); currencySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/currency`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currency: ccy }),
    })
    const json = await res.json()
    if (json.result) currencyByMbNo.value = { ...currencyByMbNo.value, [id]: ccy }
    else showToast(json.message || '통화 변경에 실패했습니다.', 'error')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '통화 변경에 실패했습니다.', 'error')
  } finally {
    const s2 = new Set(currencySaving.value); s2.delete(id); currencySaving.value = s2
  }
}

// 입력/표시 통화 설정 (''=없음=결제통화로 입력, 그 외 USD/CNY)
const setSubCurrency = async (mbNo: string | number, ccy: '' | 'USD' | 'CNY') => {
  const id = Number(mbNo)
  if (subCurrencySaving.value.has(id) || (subCurrencyOf(id) ?? '') === ccy) return
  const s = new Set(subCurrencySaving.value); s.add(id); subCurrencySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/subCurrency`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subCurrency: ccy }),
    })
    const json = await res.json()
    if (json.result) {
      const map = { ...subCurrencyByMbNo.value }
      if (ccy) map[id] = ccy; else delete map[id]
      subCurrencyByMbNo.value = map
    } else showToast(json.message || '입력 통화 변경에 실패했습니다.', 'error')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '입력 통화 변경에 실패했습니다.', 'error')
  } finally {
    const s2 = new Set(subCurrencySaving.value); s2.delete(id); subCurrencySaving.value = s2
  }
}

// 소재 국가 설정 (''=미지정, KR/CN)
const setCountry = async (mbNo: string | number, country: Country) => {
  const id = Number(mbNo)
  if (countrySaving.value.has(id) || (countryOf(id) ?? '') === country) return
  const s = new Set(countrySaving.value); s.add(id); countrySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/country`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country }),
    })
    const json = await res.json()
    if (json.result) {
      const map = { ...countryByMbNo.value }
      if (country) map[id] = country; else delete map[id]
      countryByMbNo.value = map
    } else showToast(json.message || '국가 변경에 실패했습니다.', 'error')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '국가 변경에 실패했습니다.', 'error')
  } finally {
    const s2 = new Set(countrySaving.value); s2.delete(id); countrySaving.value = s2
  }
}

// 세그먼트 버튼 색 — 활성 통화별
const ccyActiveClass = (c: string): string => {
  if (c === 'USD') return 'bg-emerald-500 text-white'
  if (c === 'CNY') return 'bg-amber-500 text-white'
  if (c === 'KRW') return 'bg-indigo-500 text-white'
  return 'bg-gray-400 text-white' // 없음
}
const countryActiveClass = (c: string): string => {
  if (c === 'KR') return 'bg-sky-500 text-white'
  if (c === 'CN') return 'bg-rose-500 text-white'
  return 'bg-gray-400 text-white' // 미지정
}
const inactiveClass ='bg-white text-gray-500 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-white/5'
</script>

<template>
  <div class="p-6">
    <div style="max-width: 920px">
      <h1 class="mb-2 text-base font-bold text-gray-900 dark:text-white">거래 통화</h1>
      <p class="mb-4 text-sm text-gray-500 dark:text-gray-400">
        PCB 협력사별 거래 통화를 지정합니다. <b>관리자와의 결제 통화</b>(KRW/USD/CNY)는 관리자↔이 협력사 견적·발주의 정본 통화입니다.
        <b>입력 통화</b>를 결제 통화와 다르게 두면 협력사가 그 통화로 입력하고 제출 시 결제 통화로 환산·박제됩니다(원본 보존).
        마스터딜러↔하위 협력사 결제 통화는 ‘마스터딜러 소속’ 화면에서 별도로 설정합니다.
        <b>소재 국가</b>는 통화 결정의 힌트이자, 같은 국가끼리의 거래(예: 마스터딜러(중국)↔협력사(중국))를 국내 물류로 구분하는 데 쓰입니다.
      </p>

      <div class="mb-3 flex items-center gap-3">
        <input
          v-model="search"
          type="text"
          placeholder="회사명·담당자·이메일 검색"
          class="w-64 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <span class="text-xs text-gray-500 dark:text-gray-400">
          전체 {{ partners.length }} · USD {{ usdCount }} · CNY {{ cnyCount }} · 입력통화 {{ inputCount }} · 한국 {{ krCount }} · 중국 {{ cnCount }}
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
                <th class="px-4 py-2 font-medium w-44 text-center">소재 국가</th>
                <th class="px-4 py-2 font-medium w-48 text-center">관리자와 결제 통화</th>
                <th class="px-4 py-2 font-medium w-44 text-center">입력 통화</th>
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
                  <div class="inline-flex overflow-hidden rounded border border-gray-300 dark:border-gray-600">
                    <button
                      v-for="c in COUNTRY_OPTIONS"
                      :key="c || 'none'"
                      type="button"
                      class="whitespace-nowrap px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50"
                      :class="(countryOf(p.mb_no) ?? '') === c ? countryActiveClass(c) : inactiveClass"
                      :disabled="countrySaving.has(Number(p.mb_no))"
                      @click="setCountry(p.mb_no, c)"
                    >{{ countryLabel(c) }}</button>
                  </div>
                </td>
                <td class="px-4 py-2 text-center">
                  <div class="inline-flex overflow-hidden rounded border border-gray-300 dark:border-gray-600">
                    <button
                      v-for="c in CCY_OPTIONS"
                      :key="c"
                      type="button"
                      class="whitespace-nowrap px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50"
                      :class="currencyOf(p.mb_no) === c ? ccyActiveClass(c) : inactiveClass"
                      :disabled="currencySaving.has(Number(p.mb_no))"
                      @click="setCurrency(p.mb_no, c)"
                    >{{ c }}</button>
                  </div>
                </td>
                <td class="px-4 py-2 text-center">
                  <div class="inline-flex overflow-hidden rounded border border-gray-300 dark:border-gray-600">
                    <button
                      v-for="c in INPUT_OPTIONS"
                      :key="c || 'none'"
                      type="button"
                      class="whitespace-nowrap px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50"
                      :class="(subCurrencyOf(p.mb_no) ?? '') === c ? ccyActiveClass(c) : inactiveClass"
                      :disabled="subCurrencySaving.has(Number(p.mb_no))"
                      @click="setSubCurrency(p.mb_no, c)"
                    >{{ c || '없음' }}</button>
                  </div>
                </td>
              </tr>
              <tr v-if="filtered.length === 0">
                <td colspan="5" class="px-4 py-10 text-center text-sm text-gray-400">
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
