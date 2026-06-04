<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import { useCurrentUser } from '../composables/useCurrentUser'
import { statusStyle } from '../utils/statusStyle'
import ShipmentProtoPanel from '../components/shipment/ShipmentProtoPanel.vue'
import { loadProtoData, PROTO_DEFAULT_STATUS } from './ShipmentProto.types'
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

interface ProtoListRow {
  partnerOrderId: number
  itName: string
  itId: string
  partnerName: string | null
  orderStatus: string | null
}

const rows = computed<ProtoListRow[]>(() => {
  const out: ProtoListRow[] = []
  for (const est of estimates.value) {
    for (const po of est.partnerOrders || []) {
      out.push({
        partnerOrderId: po.id,
        itName: est.itName,
        itId: est.itId,
        partnerName: po.partnerName,
        orderStatus: po.status,
      })
    }
  }
  return out
})

// 발주서별 목업 진행 상태 (localStorage)
const protoStatusMap = ref<Map<number, { status: string; started: boolean }>>(new Map())
const refreshProtoStatuses = () => {
  const m = new Map<number, { status: string; started: boolean }>()
  for (const r of rows.value) {
    const d = loadProtoData(r.partnerOrderId)
    m.set(r.partnerOrderId, {
      status: d.status,
      started: d.history.length > 0 || d.status !== PROTO_DEFAULT_STATUS,
    })
  }
  protoStatusMap.value = m
}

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
    refreshProtoStatuses()
  } catch (e) {
    console.error('Failed to fetch proto list:', e)
    showToast('목록을 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

// ────────────── 선택 ──────────────
const selectedId = ref<number | null>(null)
const selectedName = ref('')

const select = (r: ProtoListRow) => {
  selectedId.value = r.partnerOrderId
  selectedName.value = `${r.itName} · ${r.partnerName || ''}`
}

const onPanelChanged = () => refreshProtoStatuses()

onMounted(fetchList)
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="flex items-center justify-between mb-2 gap-3 flex-wrap">
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">선적 목업</h1>
        <span class="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
          임시 · 프론트 전용 · 브라우저 저장
        </span>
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
      발주서를 선택해 선적 진행을 단계별로 처리합니다. 데이터는 이 브라우저에만 저장되며, 관리자 ↔ 협력사 로그인을 번갈아 같은 발주서를 열면 진행 상태를 주고받습니다.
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
                v-if="protoStatusMap.get(r.partnerOrderId)?.started"
                class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
                :class="statusStyle(protoStatusMap.get(r.partnerOrderId)?.status)"
              >{{ protoStatusMap.get(r.partnerOrderId)?.status }}</span>
              <span
                v-else
                class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] text-gray-400 border border-dashed border-gray-300 dark:border-gray-600"
              >미시작</span>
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
        <ShipmentProtoPanel
          v-else
          :key="selectedId"
          :partner-order-doc-id="selectedId"
          :partner-order-name="selectedName"
          @changed="onPanelChanged"
        />
      </div>
    </div>
  </div>
</template>
