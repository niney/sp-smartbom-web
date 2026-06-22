<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { authFetch } from '../../services/fetchService'
import type { Partner } from '../../types/bom'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const props = defineProps<{
  isOpen: boolean
  samplepcbUrl: string
  totalItemCount: number
  selectedItemCount: number
  // 지정 시 이 mb_no 후보만 노출(마스터딜러: 내 하위 협력사로 제한)
  allowedMbNos?: number[]
  // 모달 오픈 시 미리 선택 상태로 표시할 협력사 (기존 배정 협력사)
  preselectedMbNos?: number[]
  // 관리자 진입 시 마스터딜러를 후보에 합쳐 노출 (그누보드 /api/partner 는 mb_partner_auth>0 만 반환해 마스터딜러가 빠짐)
  includeMasterDealers?: boolean
  // PCB 전용: 협력사 거래 통화(USD/KRW) 배지·토글 노출 (xpse mb_currency)
  showCurrency?: boolean
  // PCB 전용: 협력사에게 제시할 '예상 배송일' 날짜 입력 노출. 협력사가 조정 가능한 기준값.
  showDeliveryDate?: boolean
  // showDeliveryDate 일 때 prefill 할 기본 예상 배송일(YYYY-MM-DD). 고객 견적의 예상 배송일에서 가져옴.
  defaultDeliveryDate?: string | null
}>()

const isAllItemSelected = computed(() => props.totalItemCount === props.selectedItemCount)

const emit = defineEmits<{
  close: []
  submit: [partners: Partner[], suggestedDeliveryDate: string | null]
}>()

// 제시 예상 배송일(YYYY-MM-DD) — showDeliveryDate 일 때만. 빈값=미제시(null).
const deliveryDateInput = ref('')

const allPartners = ref<Partner[]>([])
const selectedPartners = ref<Partner[]>([])
const loading = ref(false)
const leftSelected = ref<Set<string>>(new Set())
const rightSelected = ref<Set<string>>(new Set())
// 후보 중 마스터딜러인 mb_no (뱃지 표시용)
const masterDealerIds = ref<Set<number>>(new Set())
const isMasterDealer = (mbNo: string | number) => masterDealerIds.value.has(Number(mbNo))

// 협력사 거래 통화 (showCurrency 시) — mb_no -> 'KRW'|'USD'
const currencyByMbNo = ref<Record<number, 'KRW' | 'USD'>>({})
const currencySaving = ref<Set<number>>(new Set())
const currencyOf = (mbNo: string | number): 'KRW' | 'USD' => currencyByMbNo.value[Number(mbNo)] ?? 'KRW'

const fetchCurrencies = async (mbNos: number[]) => {
  if (!props.showCurrency || mbNos.length === 0) return
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerCurrencies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mbNos }),
    })
    const json = await res.json()
    if (json.result && json.data) {
      const map: Record<number, 'KRW' | 'USD'> = {}
      for (const [k, v] of Object.entries(json.data)) map[Number(k)] = v === 'USD' ? 'USD' : 'KRW'
      currencyByMbNo.value = map
    }
  } catch (e) {
    console.error('협력사 통화 조회 실패:', e)
  }
}

const toggleCurrency = async (mbNo: string | number) => {
  const id = Number(mbNo)
  if (currencySaving.value.has(id)) return
  const next: 'KRW' | 'USD' = currencyOf(id) === 'USD' ? 'KRW' : 'USD'
  const s = new Set(currencySaving.value); s.add(id); currencySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/currency`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currency: next }),
    })
    const json = await res.json()
    if (json.result) currencyByMbNo.value = { ...currencyByMbNo.value, [id]: next }
  } catch (e) {
    console.error('협력사 통화 변경 실패:', e)
  } finally {
    const s2 = new Set(currencySaving.value); s2.delete(id); currencySaving.value = s2
  }
}

// 협력사 부화폐 (showCurrency 시) — mb_no -> 'CNY' (없으면 키 없음). 주화폐와 별개로 위안화 입력/표시 보조.
const subCurrencyByMbNo = ref<Record<number, string>>({})
const subCurrencySaving = ref<Set<number>>(new Set())
const subCurrencyOf = (mbNo: string | number): string | null => subCurrencyByMbNo.value[Number(mbNo)] ?? null

const fetchSubCurrencies = async (mbNos: number[]) => {
  if (!props.showCurrency || mbNos.length === 0) return
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerSubCurrencies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mbNos }),
    })
    const json = await res.json()
    if (json.result && json.data) {
      const map: Record<number, string> = {}
      for (const [k, v] of Object.entries(json.data)) map[Number(k)] = String(v)
      subCurrencyByMbNo.value = map
    }
  } catch (e) {
    console.error('협력사 부화폐 조회 실패:', e)
  }
}

// 부화폐 토글 — 없음 ⇄ CNY (현재 위안화만 지원)
const toggleSubCurrency = async (mbNo: string | number) => {
  const id = Number(mbNo)
  if (subCurrencySaving.value.has(id)) return
  const next = subCurrencyOf(id) === 'CNY' ? '' : 'CNY'
  const s = new Set(subCurrencySaving.value); s.add(id); subCurrencySaving.value = s
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partner/${id}/subCurrency`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subCurrency: next }),
    })
    const json = await res.json()
    if (json.result) {
      const map = { ...subCurrencyByMbNo.value }
      if (next) map[id] = next; else delete map[id]
      subCurrencyByMbNo.value = map
    }
  } catch (e) {
    console.error('협력사 부화폐 변경 실패:', e)
  } finally {
    const s2 = new Set(subCurrencySaving.value); s2.delete(id); subCurrencySaving.value = s2
  }
}

const selectedIds = computed(() => new Set(selectedPartners.value.map(p => p.mb_no)))
const allowedSet = computed(() => props.allowedMbNos ? new Set(props.allowedMbNos.map(Number)) : null)
const availablePartners = computed(() => allPartners.value
  .filter(p => !selectedIds.value.has(p.mb_no))
  .filter(p => !allowedSet.value || allowedSet.value.has(Number(p.mb_no))))

const fetchPartners = async () => {
  if (!props.samplepcbUrl) return
  loading.value = true
  try {
    const response = await fetch(`${props.samplepcbUrl}/api/partner?w=rpl`, {
      method: 'GET',
      credentials: 'include',
    })
    const json = await response.json()
    let partners: Partner[] = json.result && Array.isArray(json.data) ? json.data : []

    // 관리자 진입 시 마스터딜러를 후보 앞쪽에 합쳐 노출 (그누보드 목록엔 없음)
    if (props.includeMasterDealers) {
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
          // 그누보드 목록과 중복되면 마스터딜러 항목 우선
          partners = [...mapped, ...partners.filter(p => !ids.has(Number(p.mb_no)))]
        }
      } catch (e) {
        console.error('마스터딜러 후보 로딩 실패:', e)
      }
    }

    allPartners.value = partners
    const ids = partners.map(p => Number(p.mb_no))
    fetchCurrencies(ids)
    fetchSubCurrencies(ids)
    if (props.preselectedMbNos && props.preselectedMbNos.length > 0) {
      const preset = new Set(props.preselectedMbNos.map(Number))
      selectedPartners.value = allPartners.value.filter(p => preset.has(Number(p.mb_no)))
    }
  } catch (e) {
    console.error('협력사 목록 로딩 실패:', e)
  } finally {
    loading.value = false
  }
}

watch(() => props.isOpen, (open) => {
  if (open) {
    selectedPartners.value = []
    leftSelected.value = new Set()
    rightSelected.value = new Set()
    masterDealerIds.value = new Set()
    deliveryDateInput.value = props.defaultDeliveryDate ?? ''
    fetchPartners()
  }
})

const toggleLeftSelect = (mbNo: string) => {
  const s = new Set(leftSelected.value)
  if (s.has(mbNo)) s.delete(mbNo); else s.add(mbNo)
  leftSelected.value = s
}

const toggleRightSelect = (mbNo: string) => {
  const s = new Set(rightSelected.value)
  if (s.has(mbNo)) s.delete(mbNo); else s.add(mbNo)
  rightSelected.value = s
}

const addPartner = (partner: Partner) => {
  if (!selectedIds.value.has(partner.mb_no)) {
    selectedPartners.value = [...selectedPartners.value, partner]
  }
  leftSelected.value = new Set()
}

const removePartner = (partner: Partner) => {
  selectedPartners.value = selectedPartners.value.filter(p => p.mb_no !== partner.mb_no)
  rightSelected.value = new Set()
}

const addSelected = () => {
  const toAdd = availablePartners.value.filter(p => leftSelected.value.has(p.mb_no))
  selectedPartners.value = [...selectedPartners.value, ...toAdd]
  leftSelected.value = new Set()
}

const removeSelected = () => {
  selectedPartners.value = selectedPartners.value.filter(p => !rightSelected.value.has(p.mb_no))
  rightSelected.value = new Set()
}

const addAll = () => {
  selectedPartners.value = [...allPartners.value]
  leftSelected.value = new Set()
}

const removeAll = () => {
  selectedPartners.value = []
  rightSelected.value = new Set()
}

const handleSubmit = () => {
  const date = props.showDeliveryDate && deliveryDateInput.value ? deliveryDateInput.value : null
  emit('submit', [...selectedPartners.value], date)
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 750px; max-width: 90vw; max-height: 80vh;"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700">
        <div>
          <h3 class="text-base font-semibold m-0">협력사 견적요청</h3>
          <p class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400">
            견적을 요청할 협력사를 선택하세요
          </p>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer
            text-gray-400 hover:text-gray-700 hover:bg-gray-100
            dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10"
          @click="emit('close')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 본문 -->
      <div class="flex-1 overflow-hidden px-5 py-4">
        <!-- 로딩 -->
        <div v-if="loading" class="flex items-center justify-center py-12">
          <svg class="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span class="ml-2 text-sm text-gray-500 dark:text-gray-400">협력사 목록 로딩중...</span>
        </div>

        <div v-else class="flex flex-col gap-3">
          <!-- BOM 항목 선택 상태 -->
          <div
            class="flex items-center gap-2 px-3 py-2 rounded-lg text-[13px]"
            :class="isAllItemSelected
              ? 'bg-indigo-50 border border-indigo-200 text-indigo-600 dark:bg-indigo-500/[0.08] dark:border-indigo-500/15 dark:text-indigo-300'
              : 'bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-500/[0.08] dark:border-amber-500/15 dark:text-amber-300'"
          >
            <!-- 전체 선택: 체크 아이콘 -->
            <svg v-if="isAllItemSelected" class="w-3.5 h-3.5 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <!-- 부분 선택: 경고 아이콘 -->
            <svg v-else class="w-3.5 h-3.5 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
            <span v-if="isAllItemSelected">전체 {{ totalItemCount }}건 견적요청</span>
            <span v-else><strong>{{ selectedItemCount }}</strong> / {{ totalItemCount }}건 선택됨</span>
          </div>

          <!-- PCB 전용: 납기 요청일 — 협력사에게 요청할 납기일. 고객 견적의 예상 배송일을 가져와 prefill, 수정 가능. -->
          <div v-if="showDeliveryDate" class="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg text-[13px] bg-gray-50 border border-gray-200 dark:bg-white/5 dark:border-gray-700">
            <label class="shrink-0 font-medium text-gray-600 dark:text-gray-300">납기 요청일</label>
            <input
              v-model="deliveryDateInput"
              type="date"
              class="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
            <span class="text-[11px] text-gray-400 dark:text-gray-500">협력사에게 요청할 납기일. 협력사가 조정할 수 있습니다.</span>
          </div>

          <div class="flex gap-3 h-[400px]">
          <!-- 왼쪽: 협력사 리스트 -->
          <div class="flex-1 flex flex-col min-w-0">
            <div class="text-xs font-semibold mb-2 tracking-wider uppercase text-gray-500 dark:text-gray-400">
              협력사 목록 ({{ availablePartners.length }})
            </div>
            <div
              class="flex-1 border rounded-lg overflow-y-auto
                border-gray-200 bg-gray-50
                dark:border-gray-700 dark:bg-[#12151a]"
            >
              <div
                v-for="partner in availablePartners"
                :key="partner.mb_no"
                class="flex items-center gap-2 px-3 py-2 cursor-pointer border-b last:border-b-0 transition-colors select-none"
                :class="[
                  'border-gray-100 dark:border-gray-700/50',
                  leftSelected.has(partner.mb_no)
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-600/20 dark:text-indigo-300'
                    : 'hover:bg-gray-100 dark:hover:bg-white/5'
                ]"
                @click="toggleLeftSelect(partner.mb_no)"
                @dblclick="addPartner(partner)"
              >
                <div class="flex-1 min-w-0">
                  <div class="text-sm font-medium truncate flex items-center gap-1">
                    <span class="truncate">{{ partner.mb_2 }}</span>
                    <span
                      v-if="isMasterDealer(partner.mb_no)"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
                    >마스터딜러</span>
                    <button
                      v-if="showCurrency"
                      type="button"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                      :class="currencyOf(partner.mb_no) === 'USD'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-gray-200 text-gray-600 dark:bg-gray-600/40 dark:text-gray-300'"
                      :disabled="currencySaving.has(Number(partner.mb_no))"
                      :title="currencyOf(partner.mb_no) === 'USD' ? '외국 협력사(USD) — 클릭 시 KRW로 변경' : '국내 협력사(KRW) — 클릭 시 USD로 변경'"
                      @click.stop="toggleCurrency(partner.mb_no)"
                    >{{ currencyOf(partner.mb_no) === 'USD' ? 'USD $' : 'KRW ₩' }}</button>
                    <button
                      v-if="showCurrency"
                      type="button"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                      :class="subCurrencyOf(partner.mb_no) === 'CNY'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-gray-100 text-gray-400 dark:bg-gray-700/40 dark:text-gray-500'"
                      :disabled="subCurrencySaving.has(Number(partner.mb_no))"
                      :title="subCurrencyOf(partner.mb_no) === 'CNY' ? '부화폐 위안화(¥) — 클릭 시 해제' : '부화폐 없음 — 클릭 시 위안화(¥) 추가'"
                      @click.stop="toggleSubCurrency(partner.mb_no)"
                    >{{ subCurrencyOf(partner.mb_no) === 'CNY' ? '부 ¥' : '부 ―' }}</button>
                  </div>
                  <div class="text-[11px] truncate text-gray-400 dark:text-gray-500">
                    {{ partner.mb_name }} · {{ partner.mb_email }}
                    <span v-if="partner.mb_14" class="ml-1 px-1 py-0.5 rounded text-[10px]
                      bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300">
                      {{ partner.mb_14 }}
                    </span>
                  </div>
                </div>
              </div>
              <div v-if="availablePartners.length === 0" class="flex items-center justify-center h-full text-sm text-gray-400 dark:text-gray-500">
                모든 협력사가 선택되었습니다
              </div>
            </div>
          </div>

          <!-- 중앙: 이동 버튼 -->
          <div class="flex flex-col items-center justify-center gap-2 px-1">
            <button
              class="w-9 h-9 flex items-center justify-center rounded-lg border text-sm transition-colors disabled:opacity-30 cursor-pointer
                border-gray-300 text-gray-600 hover:bg-gray-100 hover:border-gray-400
                dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10 dark:hover:border-gray-500"
              :disabled="leftSelected.size === 0"
              title="선택 항목 추가"
              @click="addSelected"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </button>
            <button
              class="w-9 h-9 flex items-center justify-center rounded-lg border text-sm transition-colors disabled:opacity-30 cursor-pointer
                border-gray-300 text-gray-600 hover:bg-gray-100 hover:border-gray-400
                dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10 dark:hover:border-gray-500"
              :disabled="rightSelected.size === 0"
              title="선택 항목 제거"
              @click="removeSelected"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </button>
            <div class="w-px h-4 bg-gray-200 dark:bg-gray-700"></div>
            <button
              class="w-9 h-9 flex items-center justify-center rounded-lg border text-sm transition-colors disabled:opacity-30 cursor-pointer
                border-gray-300 text-gray-600 hover:bg-gray-100 hover:border-gray-400
                dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10 dark:hover:border-gray-500"
              :disabled="availablePartners.length === 0"
              title="전체 추가"
              @click="addAll"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M11.25 4.5l7.5 7.5-7.5 7.5m-6-15l7.5 7.5-7.5 7.5" />
              </svg>
            </button>
            <button
              class="w-9 h-9 flex items-center justify-center rounded-lg border text-sm transition-colors disabled:opacity-30 cursor-pointer
                border-gray-300 text-gray-600 hover:bg-gray-100 hover:border-gray-400
                dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10 dark:hover:border-gray-500"
              :disabled="selectedPartners.length === 0"
              title="전체 제거"
              @click="removeAll"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M18.75 19.5l-7.5-7.5 7.5-7.5m-6 15l-7.5-7.5 7.5-7.5" />
              </svg>
            </button>
          </div>

          <!-- 오른쪽: 선택된 협력사 -->
          <div class="flex-1 flex flex-col min-w-0">
            <div class="text-xs font-semibold mb-2 tracking-wider uppercase text-gray-500 dark:text-gray-400">
              선택된 협력사 ({{ selectedPartners.length }})
            </div>
            <div
              class="flex-1 border rounded-lg overflow-y-auto
                border-gray-200 bg-gray-50
                dark:border-gray-700 dark:bg-[#12151a]"
            >
              <div
                v-for="partner in selectedPartners"
                :key="partner.mb_no"
                class="flex items-center gap-2 px-3 py-2 cursor-pointer border-b last:border-b-0 transition-colors select-none"
                :class="[
                  'border-gray-100 dark:border-gray-700/50',
                  rightSelected.has(partner.mb_no)
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-600/20 dark:text-indigo-300'
                    : 'hover:bg-gray-100 dark:hover:bg-white/5'
                ]"
                @click="toggleRightSelect(partner.mb_no)"
                @dblclick="removePartner(partner)"
              >
                <div class="flex-1 min-w-0">
                  <div class="text-sm font-medium truncate flex items-center gap-1">
                    <span class="truncate">{{ partner.mb_2 }}</span>
                    <span
                      v-if="isMasterDealer(partner.mb_no)"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
                    >마스터딜러</span>
                    <button
                      v-if="showCurrency"
                      type="button"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                      :class="currencyOf(partner.mb_no) === 'USD'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-gray-200 text-gray-600 dark:bg-gray-600/40 dark:text-gray-300'"
                      :disabled="currencySaving.has(Number(partner.mb_no))"
                      :title="currencyOf(partner.mb_no) === 'USD' ? '외국 협력사(USD) — 클릭 시 KRW로 변경' : '국내 협력사(KRW) — 클릭 시 USD로 변경'"
                      @click.stop="toggleCurrency(partner.mb_no)"
                    >{{ currencyOf(partner.mb_no) === 'USD' ? 'USD $' : 'KRW ₩' }}</button>
                    <button
                      v-if="showCurrency"
                      type="button"
                      class="shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50"
                      :class="subCurrencyOf(partner.mb_no) === 'CNY'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-gray-100 text-gray-400 dark:bg-gray-700/40 dark:text-gray-500'"
                      :disabled="subCurrencySaving.has(Number(partner.mb_no))"
                      :title="subCurrencyOf(partner.mb_no) === 'CNY' ? '부화폐 위안화(¥) — 클릭 시 해제' : '부화폐 없음 — 클릭 시 위안화(¥) 추가'"
                      @click.stop="toggleSubCurrency(partner.mb_no)"
                    >{{ subCurrencyOf(partner.mb_no) === 'CNY' ? '부 ¥' : '부 ―' }}</button>
                  </div>
                  <div class="text-[11px] truncate text-gray-400 dark:text-gray-500">
                    {{ partner.mb_name }} · {{ partner.mb_email }}
                    <span v-if="partner.mb_14" class="ml-1 px-1 py-0.5 rounded text-[10px]
                      bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300">
                      {{ partner.mb_14 }}
                    </span>
                  </div>
                </div>
              </div>
              <div v-if="selectedPartners.length === 0" class="flex items-center justify-center h-full text-sm text-gray-400 dark:text-gray-500">
                협력사를 선택해주세요
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>

      <!-- 푸터 -->
      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t shrink-0 border-gray-200 dark:border-gray-700">
        <button
          class="px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer
            text-gray-500 hover:text-gray-700 hover:bg-gray-100
            dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10"
          @click="emit('close')"
        >
          취소
        </button>
        <button
          class="px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer
            bg-indigo-600 hover:bg-indigo-700 text-white
            dark:bg-indigo-600 dark:hover:bg-indigo-500"
          :disabled="selectedPartners.length === 0 && !(props.preselectedMbNos && props.preselectedMbNos.length > 0)"
          @click="handleSubmit"
        >
          견적요청 ({{ selectedPartners.length }})
        </button>
      </div>
    </div>
  </div>
</template>
