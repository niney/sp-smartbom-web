<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import { useCurrentUser } from '../composables/useCurrentUser'
import { statusStyle } from '../utils/statusStyle'
import ShipmentDocBoard from '../components/shipment/ShipmentDocBoard.vue'
import type { EstimateWithOrders, SearchResponse } from './ShipmentTracking.types'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { showToast } = useToast()
const { role, user } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')
const roleLabel = computed(() => (isAdmin.value ? '관리자' : '협력사'))

// ────────────── 목록 ──────────────
const q = ref('')
const partnerMbNo = ref('')
const loading = ref(false)
const estimates = ref<EstimateWithOrders[]>([])

interface ShipmentListRow {
  partnerOrderId: number
  mbNo: number
  parentMbNo: number
  itName: string
  itId: string
  partnerName: string | null
  orderStatus: string | null
  shipmentCount: number
  doneCount: number
  started: boolean
  allDone: boolean
}

const rows = computed<ShipmentListRow[]>(() => {
  const out: ShipmentListRow[] = []
  for (const est of estimates.value) {
    for (const po of est.partnerOrders || []) {
      // 발주서당 N건 — 선적 진행을 집계
      const shs = po.shipments || []
      const done = shs.filter((s) => s.status === '완료').length
      out.push({
        partnerOrderId: po.id,
        mbNo: po.mbNo,
        parentMbNo: po.parentMbNo,
        itName: est.itName,
        itId: est.itId,
        partnerName: po.partnerName,
        orderStatus: po.status,
        shipmentCount: shs.length,
        doneCount: done,
        started: shs.length > 0,
        allDone: shs.length > 0 && done === shs.length,
      })
    }
  }
  return out
})

const fetchList = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({ page: '1', size: '100' })
    if (q.value) params.set('q', q.value)
    if (isAdmin.value && partnerMbNo.value) params.set('partnerMbNo', partnerMbNo.value)
    const res = await authFetch(
      `${searchServerUrl}/api/spPartnerOrders/_searchWithPartnerOrders?${params}`,
    )
    const json: SearchResponse = await res.json()
    estimates.value = json.data || []
  } catch (e) {
    console.error('Failed to fetch shipment list:', e)
    showToast('목록을 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

// ────────────── 선택 ──────────────
const selectedId = ref<number | null>(null)
const selectedName = ref('')
// 마스터딜러: 선택한 발주서 트랙에 따른 강제 역할 (자기 POD=협력사, 하위 POD=관리자)
const selectedForcedRole = ref<'ADMIN' | 'PARTNER' | undefined>(undefined)
const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')

const select = (r: ShipmentListRow) => {
  selectedId.value = r.partnerOrderId
  selectedName.value = `${r.itName} · ${r.partnerName || ''}`
  if (isMasterDealer.value && user.value?.mbNo != null) {
    // 하위 발주서(parent=나)면 내가 관리자 측, 자기 발주서(mb_no=나, parent=0)면 협력사 측
    selectedForcedRole.value = r.parentMbNo === user.value.mbNo ? 'ADMIN' : 'PARTNER'
  } else {
    selectedForcedRole.value = undefined
  }
}

const onPanelChanged = () => fetchList()

onMounted(fetchList)
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="flex items-center justify-between mb-2 gap-3 flex-wrap">
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">물류/선적</h1>
      </div>
      <span
        class="text-[11px] font-medium px-2 py-1 rounded-full"
        :class="isAdmin
          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'"
      >
        현재 로그인: {{ roleLabel }}<span v-if="user?.mbName"> ({{ user.mbName }})</span>
      </span>
    </div>
    <p class="text-xs text-gray-500 dark:text-gray-400 mb-4">
      발주서를 선택해 선적 진행을 단계별로 처리합니다. 관리자 ↔ 협력사가 같은 발주서를 열어 단계를 주고받습니다.
    </p>

    <!-- 검색 -->
    <div class="flex items-center gap-3 mb-4">
      <input
        v-model="q"
        type="text"
        placeholder="검색어 (아이템명/협력사)"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500"
        @keydown.enter="fetchList"
      />
      <input
        v-if="isAdmin"
        v-model="partnerMbNo"
        type="text"
        placeholder="협력사 회원번호"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500 w-36"
        @keydown.enter="fetchList"
      />
      <button
        class="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 cursor-pointer"
        @click="fetchList"
      >검색</button>
    </div>

    <!-- 2분할: 목록 + 상세 -->
    <div class="flex gap-4 items-start">
      <!-- 좌: 발주서 목록 -->
      <div class="w-[380px] shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900/40">
        <div class="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/40 border-b border-gray-200 dark:border-gray-700">
          발주서 {{ rows.length }}건
        </div>
        <div v-if="loading" class="px-4 py-12 text-center text-sm text-gray-400">불러오는 중...</div>
        <div v-else-if="rows.length === 0" class="px-4 py-12 text-center text-sm text-gray-400">발주서가 없습니다.</div>
        <ul v-else class="max-h-[calc(100vh-260px)] overflow-auto divide-y divide-gray-100 dark:divide-gray-700/60">
          <li
            v-for="r in rows"
            :key="r.partnerOrderId"
            class="px-3 py-2.5 cursor-pointer transition-colors"
            :class="selectedId === r.partnerOrderId
              ? 'bg-indigo-50 dark:bg-indigo-900/20'
              : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'"
            @click="select(r)"
          >
            <div class="flex items-center gap-2">
              <span class="flex-1 min-w-0 truncate text-sm text-gray-900 dark:text-white">{{ r.itName }}</span>
              <span
                v-if="!r.started"
                class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] text-gray-400 border border-dashed border-gray-300 dark:border-gray-600"
              >미시작</span>
              <span
                v-else-if="r.allDone"
                class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
                :class="statusStyle('완료')"
              >완료</span>
              <span
                v-else
                class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300"
              >{{ r.doneCount }}/{{ r.shipmentCount }} 완료</span>
            </div>
            <div class="flex items-center gap-2 mt-0.5">
              <span class="text-[11px] text-gray-500 dark:text-gray-400 truncate">{{ r.partnerName || '-' }}</span>
              <span
                v-if="r.orderStatus"
                class="shrink-0 inline-block rounded-full px-1.5 py-0.5 text-[10px]"
                :class="statusStyle(r.orderStatus)"
              >{{ r.orderStatus }}</span>
            </div>
          </li>
        </ul>
      </div>

      <!-- 우: 선택된 발주서 상세 -->
      <div class="flex-1 min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-5">
        <div v-if="selectedId === null" class="py-20 text-center text-sm text-gray-400">
          ← 왼쪽에서 발주서를 선택하세요.
        </div>
        <ShipmentDocBoard
          v-else
          :key="selectedId"
          :partner-order-doc-id="selectedId"
          :partner-order-name="selectedName"
          :forced-role="selectedForcedRole"
          @changed="onPanelChanged"
        />
      </div>
    </div>
  </div>
</template>
