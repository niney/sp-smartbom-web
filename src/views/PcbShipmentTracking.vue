<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useCurrentUser } from '../composables/useCurrentUser'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import ShipmentListRowItem from '../components/shipment/ShipmentListRowItem.vue'
import PcbShipmentDocBoard from '../components/shipment/PcbShipmentDocBoard.vue'
import { resolveFileName } from '../types/pcbCart'
import type { PcbPartnerOrderDoc } from '../types/pcbPartnerOrderDoc'
import { partnerLabelOf } from '../types/pcbPartnerOrderDoc'
import type { ShipmentListRow, MasterDealerGroup, ShipmentOrderGroup } from './ShipmentTracking.types'

// PCB 물류/선적 — BOM ShipmentTracking 의 PCB 판.
// 발주서(sp_pcb_partner_order_document) 단위로 선적을 진행하며,
// 마스터딜러는 두 트랙(입고=하위→나 / 출고=나→관리자)을 발주서별 역할 전환으로 진행한다.
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const { role, user } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')
const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')
const myMbNo = computed(() => user.value?.mbNo ?? null)
const roleLabel = computed(() =>
  isAdmin.value ? '관리자' : isMasterDealer.value ? '마스터딜러' : '협력사',
)

const { showToast } = useToast()

const q = ref('')
const loading = ref(false)
const docs = ref<PcbPartnerOrderDoc[]>([])

// 견적건 표시명 — 파일명 우선, 없으면 아이템명
const docDisplayName = (d: PcbPartnerOrderDoc) =>
  `Q${d.itId}${d.file ? ' · ' + resolveFileName(d.file) : d.itName ? ' · ' + d.itName : ''}`

const rows = computed<ShipmentListRow[]>(() =>
  docs.value.map((d) => ({
    partnerOrderId: d.id,
    mbNo: d.mbNo,
    parentMbNo: d.parentMbNo,
    itName: docDisplayName(d),
    itId: d.itId,
    partnerName: partnerLabelOf(d),
    orderStatus: d.status,
    shipmentCount: d.shipmentCount,
    doneCount: d.doneCount,
    started: d.shipmentCount > 0,
    allDone: d.shipmentCount > 0 && d.doneCount === d.shipmentCount,
  })),
)

// 마스터딜러: 견적건(itId) 단위로 묶어 입고(하위→나) / 출고(나→관리자) 분리 — BOM 과 동일 흐름
const mdGroups = computed<MasterDealerGroup[]>(() => {
  if (!isMasterDealer.value) return []
  const map = new Map<string, MasterDealerGroup>()
  for (const r of rows.value) {
    let g = map.get(r.itId)
    if (!g) {
      g = {
        itId: r.itId,
        itName: r.itName,
        inbound: [],
        outbound: [],
        inboundAllDone: true,
        hasInbound: false,
      }
      map.set(r.itId, g)
    }
    if (myMbNo.value != null && r.parentMbNo === myMbNo.value) g.inbound.push(r)
    else g.outbound.push(r)
  }
  for (const g of map.values()) {
    g.hasInbound = g.inbound.length > 0
    g.inboundAllDone = g.inbound.every((r) => r.allDone)
  }
  return [...map.values()]
})

// 출고 게이팅: 입고가 있는데 아직 전건 완료 전이면 출고를 흐리게 (소프트)
const isOutboundGated = (g: MasterDealerGroup) => g.hasInbound && !g.inboundAllDone

// 관리자: 견적건(itId) 단위 그룹 (협력사별 발주서)
const adminGroups = computed<ShipmentOrderGroup[]>(() => {
  if (!isAdmin.value) return []
  const map = new Map<string, ShipmentOrderGroup>()
  for (const r of rows.value) {
    let g = map.get(r.itId)
    if (!g) {
      g = { itId: r.itId, itName: r.itName, orders: [] }
      map.set(r.itId, g)
    }
    g.orders.push(r)
  }
  return [...map.values()]
})

const listCountLabel = computed(() => {
  if (isMasterDealer.value) return `견적건 ${mdGroups.value.length}건`
  if (isAdmin.value) return `견적건 ${adminGroups.value.length}건`
  return `발주서 ${rows.value.length}건`
})

const fetchList = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({ page: '1', size: '100' })
    if (q.value) params.set('q', q.value)
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/_search?${params}`)
    const json: { result: boolean; data: PcbPartnerOrderDoc[] } = await res.json()
    docs.value = json.data || []
  } catch (e) {
    console.error('PCB 물류 목록 조회 실패:', e)
    showToast('목록을 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

// ────────────── 선택 ──────────────
const selectedId = ref<number | null>(null)
const selectedName = ref('')
const selectedQty = ref<number | null>(null)
// 마스터딜러: 선택한 발주서 트랙에 따른 강제 역할 (자기 발주서=협력사, 하위 발주서=관리자)
const selectedForcedRole = ref<'ADMIN' | 'PARTNER' | undefined>(undefined)

const select = (r: ShipmentListRow) => {
  selectedId.value = r.partnerOrderId
  selectedName.value = `${r.itName} · ${r.partnerName || ''}`
  selectedQty.value = docs.value.find((d) => d.id === r.partnerOrderId)?.ctQty ?? null
  if (isMasterDealer.value && user.value?.mbNo != null) {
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
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
          PCB
        </span>
      </div>
      <span
        class="text-[11px] font-medium px-2 py-1 rounded-full"
        :class="isAdmin
          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
          : isMasterDealer
            ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'"
      >
        현재 로그인: {{ roleLabel }}<span v-if="user?.mbName"> ({{ user.mbName }})</span>
      </span>
    </div>
    <p v-if="isMasterDealer" class="text-xs text-gray-500 dark:text-gray-400 mb-4">
      견적건별로 <b>① 하위 협력사에서 받기(입고)</b> → <b>② 관리자에 보내기(출고)</b> 순으로 진행합니다. 입고가 모두 완료되어야 출고를 진행하는 흐름입니다.
    </p>
    <p v-else class="text-xs text-gray-500 dark:text-gray-400 mb-4">
      PCB 발주서를 선택해 선적 진행을 단계별로 처리합니다. 관리자 ↔ 협력사가 같은 발주서를 열어 단계를 주고받습니다.
    </p>

    <!-- 검색 -->
    <div class="flex items-center gap-3 mb-4">
      <input
        v-model="q"
        type="text"
        placeholder="검색어 (견적번호/협력사)"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500"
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
          {{ listCountLabel }}
        </div>
        <div v-if="loading" class="px-4 py-12 text-center text-sm text-gray-400">불러오는 중...</div>
        <div v-else-if="rows.length === 0" class="px-4 py-12 text-center text-sm text-gray-400">발주서가 없습니다.</div>

        <!-- 마스터딜러: 견적건 단위 그룹 (입고 → 출고) -->
        <div
          v-else-if="isMasterDealer"
          class="max-h-[calc(100vh-260px)] overflow-auto divide-y divide-gray-200 dark:divide-gray-700"
        >
          <div v-for="g in mdGroups" :key="g.itId">
            <div class="px-3 py-1.5 bg-gray-100/70 dark:bg-gray-800/70 sticky top-0 z-10">
              <span class="block truncate text-xs font-semibold text-gray-700 dark:text-gray-200">{{ g.itName }}</span>
            </div>

            <!-- ① 입고: 하위에서 받기 -->
            <div class="px-3 pt-2 pb-1 flex items-center gap-1.5">
              <span class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                ① 하위에서 받기 (입고)
              </span>
              <span
                v-if="g.hasInbound && g.inboundAllDone"
                class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
              >입고 완료</span>
            </div>
            <ul v-if="g.inbound.length" class="divide-y divide-gray-100 dark:divide-gray-700/60">
              <ShipmentListRowItem
                v-for="r in g.inbound"
                :key="r.partnerOrderId"
                :row="r"
                :selected="selectedId === r.partnerOrderId"
                mode="grouped"
                @select="select(r)"
              />
            </ul>
            <div v-else class="px-3 py-1.5 text-[11px] text-gray-400">하위 발주 없음</div>

            <!-- ② 출고: 관리자에 보내기 -->
            <div class="px-3 pt-2 pb-1 flex items-center gap-1.5 flex-wrap">
              <span class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                ② 관리자에 보내기 (출고)
              </span>
              <span
                v-if="isOutboundGated(g)"
                class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
              >하위 입고 완료 후 진행</span>
            </div>
            <ul v-if="g.outbound.length" class="divide-y divide-gray-100 dark:divide-gray-700/60">
              <ShipmentListRowItem
                v-for="r in g.outbound"
                :key="r.partnerOrderId"
                :row="r"
                :selected="selectedId === r.partnerOrderId"
                mode="grouped"
                :dimmed="isOutboundGated(g)"
                @select="select(r)"
              />
            </ul>
            <div v-else class="px-3 py-1.5 text-[11px] text-gray-400">받은 발주 없음</div>
          </div>
        </div>

        <!-- 관리자: 견적건(itId) 단위 그룹 (협력사별 발주서) -->
        <div
          v-else-if="isAdmin"
          class="max-h-[calc(100vh-260px)] overflow-auto divide-y divide-gray-200 dark:divide-gray-700"
        >
          <div v-for="g in adminGroups" :key="g.itId">
            <div class="px-3 py-1.5 bg-gray-100/70 dark:bg-gray-800/70 sticky top-0 z-10 flex items-center gap-2">
              <span class="flex-1 min-w-0 truncate text-xs font-semibold text-gray-700 dark:text-gray-200">{{ g.itName }}</span>
              <span class="shrink-0 text-[10px] text-gray-400">협력사 {{ g.orders.length }}</span>
            </div>
            <ul class="divide-y divide-gray-100 dark:divide-gray-700/60">
              <ShipmentListRowItem
                v-for="r in g.orders"
                :key="r.partnerOrderId"
                :row="r"
                :selected="selectedId === r.partnerOrderId"
                mode="grouped"
                @select="select(r)"
              />
            </ul>
          </div>
        </div>

        <!-- 협력사: 평면 발주서 목록 -->
        <ul v-else class="max-h-[calc(100vh-260px)] overflow-auto divide-y divide-gray-100 dark:divide-gray-700/60">
          <ShipmentListRowItem
            v-for="r in rows"
            :key="r.partnerOrderId"
            :row="r"
            :selected="selectedId === r.partnerOrderId"
            @select="select(r)"
          />
        </ul>
      </div>

      <!-- 우: 선택된 발주서 선적 보드 -->
      <div class="flex-1 min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-5">
        <div v-if="selectedId === null" class="py-20 text-center text-sm text-gray-400">
          ← 왼쪽에서 발주서를 선택하세요.
        </div>
        <PcbShipmentDocBoard
          v-else
          :key="selectedId"
          :pcb-order-doc-id="selectedId"
          :order-name="selectedName"
          :order-qty="selectedQty"
          :forced-role="selectedForcedRole"
          @changed="onPanelChanged"
        />
      </div>
    </div>

    <ToastMessage />
  </div>
</template>
