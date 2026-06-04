<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import { useCurrentUser } from '../composables/useCurrentUser'
import ShipmentRow from '../components/shipment/ShipmentRow.vue'
import ShipmentRowExpanded from '../components/shipment/ShipmentRowExpanded.vue'
import EmptyOrdersBanner from '../components/shipment/EmptyOrdersBanner.vue'
import ShipmentUpsertModal from '../components/shipment/ShipmentUpsertModal.vue'
import ShipmentProtoModal from '../components/shipment/ShipmentProtoModal.vue'
import ShipmentDeleteDialog from '../components/shipment/ShipmentDeleteDialog.vue'
import type {
  SpShipmentDTO,
  SpShipmentUpsertDTO,
  EstimateWithOrders,
  SearchResponse,
  PartnerOrderDetailResponse,
  FlattenedShipmentRow,
  EmptyOrderRow,
  PartnerOrderItem,
} from './ShipmentTracking.types'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { showToast } = useToast()
const { role } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')

// ────────────── 검색 / 페이징 ──────────────
const searchQuery = ref('')
const partnerMbNo = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const totalCount = ref(0)
const loading = ref(false)

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

// ────────────── 응답 데이터 ──────────────
const estimates = ref<EstimateWithOrders[]>([])

let listAbort: AbortController | null = null

const fetchList = async () => {
  loading.value = true
  if (listAbort) listAbort.abort()
  listAbort = new AbortController()
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    if (searchQuery.value) params.set('q', searchQuery.value)
    if (partnerMbNo.value) params.set('partnerMbNo', partnerMbNo.value)
    const res = await authFetch(
      `${searchServerUrl}/api/spPartnerOrders/_searchWithPartnerOrders?${params}`,
      { signal: listAbort.signal },
    )
    const json: SearchResponse = await res.json()
    estimates.value = json.data || []
    totalCount.value = json.totalCount || 0
  } catch (e: any) {
    if (e?.name === 'AbortError') return
    console.error('Failed to fetch shipments:', e)
    showToast('선적 목록 조회 실패', 'error')
  } finally {
    loading.value = false
  }
}

// ────────────── 평탄화 ──────────────
const flattenedRows = computed<FlattenedShipmentRow[]>(() => {
  const rows: FlattenedShipmentRow[] = []
  for (const est of estimates.value) {
    for (const po of est.partnerOrders || []) {
      for (const sh of po.shipments || []) {
        rows.push({
          shipment: sh,
          partnerOrder: po,
          estimate: { id: est.id, itId: est.itId, itName: est.itName, status: est.status },
        })
      }
    }
  }
  // 진행 중 우선 (deliveredAt NULL → 위) → shippedAt desc
  rows.sort((a, b) => {
    const aDone = a.shipment.deliveredAt ? 1 : 0
    const bDone = b.shipment.deliveredAt ? 1 : 0
    if (aDone !== bDone) return aDone - bDone
    const aShipped = a.shipment.shippedAt || ''
    const bShipped = b.shipment.shippedAt || ''
    return bShipped.localeCompare(aShipped)
  })
  return rows
})

const emptyOrderRows = computed<EmptyOrderRow[]>(() => {
  const rows: EmptyOrderRow[] = []
  for (const est of estimates.value) {
    for (const po of est.partnerOrders || []) {
      if (!po.shipments || po.shipments.length === 0) {
        rows.push({
          partnerOrder: po,
          estimate: { id: est.id, itId: est.itId, itName: est.itName, status: est.status },
        })
      }
    }
  }
  // 납기 임박순 (NULL은 맨 아래)
  rows.sort((a, b) => {
    const aD = a.partnerOrder.deliveryDate
    const bD = b.partnerOrder.deliveryDate
    if (!aD && !bD) return 0
    if (!aD) return 1
    if (!bD) return -1
    return aD.localeCompare(bD)
  })
  return rows
})

// ────────────── 펼침 상태 ──────────────
const expandedShipmentIds = ref<Set<number>>(new Set())
const expandedEmptyOrderIds = ref<Set<number>>(new Set())

const toggleShipmentExpand = (shipmentId: number, itId: string) => {
  const next = new Set(expandedShipmentIds.value)
  if (next.has(shipmentId)) next.delete(shipmentId)
  else {
    next.add(shipmentId)
    ensureItemsLoaded(itId)
  }
  expandedShipmentIds.value = next
}

const toggleEmptyOrderExpand = (partnerOrderId: number) => {
  const next = new Set(expandedEmptyOrderIds.value)
  if (next.has(partnerOrderId)) next.delete(partnerOrderId)
  else {
    next.add(partnerOrderId)
    const row = emptyOrderRows.value.find((r) => r.partnerOrder.id === partnerOrderId)
    if (row) ensureItemsLoaded(row.estimate.itId)
  }
  expandedEmptyOrderIds.value = next
}

// ────────────── 항목 캐시 (lazy fetch) ──────────────
// itId → fetched boolean (loading 추적은 loadingItIds로)
const itemsCache = ref<Map<string, Map<number, PartnerOrderItem[]>>>(new Map())
const loadingItIds = ref<Set<string>>(new Set())

const itemsByPartnerOrderId = computed<Map<number, PartnerOrderItem[]>>(() => {
  const merged = new Map<number, PartnerOrderItem[]>()
  for (const inner of itemsCache.value.values()) {
    for (const [poId, items] of inner) merged.set(poId, items)
  }
  return merged
})

const ensureItemsLoaded = async (itId: string) => {
  if (itemsCache.value.has(itId) || loadingItIds.value.has(itId)) return
  loadingItIds.value.add(itId)
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/byItId/${itId}`)
    const json: PartnerOrderDetailResponse = await res.json()
    if (json.result && Array.isArray(json.data)) {
      const inner = new Map<number, PartnerOrderItem[]>()
      for (const po of json.data) inner.set(po.id, po.items || [])
      const next = new Map(itemsCache.value)
      next.set(itId, inner)
      itemsCache.value = next
    }
  } catch (e) {
    console.error(`Failed to fetch items for ${itId}:`, e)
    showToast('항목 조회 실패', 'error')
  } finally {
    const next = new Set(loadingItIds.value)
    next.delete(itId)
    loadingItIds.value = next
  }
}

const invalidateItemsCache = (itId: string) => {
  if (!itemsCache.value.has(itId)) return
  const next = new Map(itemsCache.value)
  next.delete(itId)
  itemsCache.value = next
}

// ────────────── 모달: 선적 추가/수정 ──────────────
const upsertModalOpen = ref(false)
const upsertMode = ref<'create' | 'edit'>('create')
const upsertPartnerOrderDocId = ref(0)
const upsertPartnerOrderName = ref('')
const upsertPartnerOrderItems = ref<PartnerOrderItem[]>([])
const upsertSiblingShipments = ref<SpShipmentDTO[]>([])
const upsertShipment = ref<SpShipmentDTO | null>(null)
const upsertItemsLoading = ref(false)
const upsertSubmitting = ref(false)
const upsertItId = ref('')

const openCreateModal = async (partnerOrderId: number) => {
  const found = findPartnerOrder(partnerOrderId)
  if (!found) return
  upsertMode.value = 'create'
  upsertPartnerOrderDocId.value = found.partnerOrder.id
  upsertPartnerOrderName.value = `${found.estimate.itName} · ${found.partnerOrder.partnerName || ''}`
  upsertSiblingShipments.value = found.partnerOrder.shipments || []
  upsertShipment.value = null
  upsertItId.value = found.estimate.itId
  await loadModalItems(found.estimate.itId, found.partnerOrder.id)
  upsertModalOpen.value = true
}

const openEditModal = async (row: FlattenedShipmentRow) => {
  upsertMode.value = 'edit'
  upsertPartnerOrderDocId.value = row.partnerOrder.id
  upsertPartnerOrderName.value = `${row.estimate.itName} · ${row.partnerOrder.partnerName || ''}`
  upsertSiblingShipments.value = row.partnerOrder.shipments || []
  upsertShipment.value = row.shipment
  upsertItId.value = row.estimate.itId
  await loadModalItems(row.estimate.itId, row.partnerOrder.id)
  upsertModalOpen.value = true
}

const loadModalItems = async (itId: string, partnerOrderId: number) => {
  upsertItemsLoading.value = true
  upsertPartnerOrderItems.value = []
  try {
    await ensureItemsLoaded(itId)
    upsertPartnerOrderItems.value =
      itemsCache.value.get(itId)?.get(partnerOrderId) || []
  } finally {
    upsertItemsLoading.value = false
  }
}

const closeUpsertModal = () => {
  upsertModalOpen.value = false
}

const submitUpsert = async (payload: SpShipmentUpsertDTO) => {
  upsertSubmitting.value = true
  try {
    let url = ''
    let method = ''
    if (upsertMode.value === 'create') {
      url = `${searchServerUrl}/api/spPartnerOrders/${upsertPartnerOrderDocId.value}/shipments`
      method = 'POST'
    } else if (upsertShipment.value) {
      url = `${searchServerUrl}/api/spShipments/${upsertShipment.value.id}`
      method = 'PATCH'
    }
    const res = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const json = await res.json()
    if (!res.ok || !json.result) {
      const msg = json.message || `저장 실패 (HTTP ${res.status})`
      showToast(msg, 'error')
      return
    }
    showToast(upsertMode.value === 'create' ? '선적이 생성되었습니다' : '선적이 수정되었습니다')
    upsertModalOpen.value = false
    invalidateItemsCache(upsertItId.value)
    await fetchList()
  } catch (e) {
    console.error('Failed to save shipment:', e)
    showToast('저장 실패', 'error')
  } finally {
    upsertSubmitting.value = false
  }
}

// ────────────── 모달: 선적 진행 목업 (프론트 전용 프로토타입) ──────────────
const protoModalOpen = ref(false)
const protoPartnerOrderDocId = ref(0)
const protoPartnerOrderName = ref('')

const openProtoModal = (partnerOrderId: number) => {
  const found = findPartnerOrder(partnerOrderId)
  protoPartnerOrderDocId.value = partnerOrderId
  protoPartnerOrderName.value = found
    ? `${found.estimate.itName} · ${found.partnerOrder.partnerName || ''}`
    : `발주서 #${partnerOrderId}`
  protoModalOpen.value = true
}

// ────────────── 삭제 다이얼로그 ──────────────
const deleteDialogOpen = ref(false)
const deleteShipment = ref<SpShipmentDTO | null>(null)
const deletePartnerOrderItems = ref<PartnerOrderItem[]>([])
const deleteItemsLoading = ref(false)
const deleteSubmitting = ref(false)
const deleteItId = ref('')

const openDeleteDialog = async (row: FlattenedShipmentRow) => {
  deleteShipment.value = row.shipment
  deleteItId.value = row.estimate.itId
  deleteDialogOpen.value = true
  deleteItemsLoading.value = true
  deletePartnerOrderItems.value = []
  try {
    await ensureItemsLoaded(row.estimate.itId)
    deletePartnerOrderItems.value =
      itemsCache.value.get(row.estimate.itId)?.get(row.partnerOrder.id) || []
  } finally {
    deleteItemsLoading.value = false
  }
}

const closeDeleteDialog = () => {
  deleteDialogOpen.value = false
}

const confirmDelete = async () => {
  if (!deleteShipment.value) return
  deleteSubmitting.value = true
  try {
    const res = await authFetch(
      `${searchServerUrl}/api/spShipments/${deleteShipment.value.id}`,
      { method: 'DELETE' },
    )
    const json = await res.json()
    if (!res.ok || !json.result) {
      showToast(json.message || `삭제 실패 (HTTP ${res.status})`, 'error')
      return
    }
    showToast('선적이 삭제되었습니다')
    deleteDialogOpen.value = false
    invalidateItemsCache(deleteItId.value)
    await fetchList()
  } catch (e) {
    console.error('Failed to delete shipment:', e)
    showToast('삭제 실패', 'error')
  } finally {
    deleteSubmitting.value = false
  }
}

// ────────────── 헬퍼 ──────────────
const findPartnerOrder = (partnerOrderId: number) => {
  for (const est of estimates.value) {
    for (const po of est.partnerOrders || []) {
      if (po.id === partnerOrderId) {
        return {
          partnerOrder: po,
          estimate: { id: est.id, itId: est.itId, itName: est.itName, status: est.status },
        }
      }
    }
  }
  return undefined
}

// ────────────── 검색 핸들러 ──────────────
const handleSearch = () => {
  currentPage.value = 1
  fetchList()
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchList()
}

const onPageSizeChange = () => {
  currentPage.value = 1
  fetchList()
}

// ────────────── lifecycle ──────────────
onMounted(() => {
  fetchList()
})

onUnmounted(() => {
  if (listAbort) listAbort.abort()
})

// 펼친 행에서 사용할 항목 lookup
const itemsForRow = (row: FlattenedShipmentRow): PartnerOrderItem[] => {
  return itemsCache.value.get(row.estimate.itId)?.get(row.partnerOrder.id) || []
}

const itemsLoadingForRow = (row: FlattenedShipmentRow): boolean => {
  return (
    loadingItIds.value.has(row.estimate.itId) &&
    !itemsCache.value.get(row.estimate.itId)?.has(row.partnerOrder.id)
  )
}
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">물류/선적</h1>
      <span class="text-sm text-gray-500 dark:text-gray-400">
        선적 {{ flattenedRows.length.toLocaleString() }}건 · 미입력 {{ emptyOrderRows.length }}건
      </span>
    </div>

    <!-- 검색 -->
    <div class="flex items-center gap-3 mb-4">
      <input
        v-model="searchQuery"
        type="text"
        placeholder="검색어 (아이템명/협력사)"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500"
        @keydown.enter="handleSearch"
      />
      <input
        v-if="isAdmin"
        v-model="partnerMbNo"
        type="text"
        placeholder="협력사 회원번호"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500 w-36"
        @keydown.enter="handleSearch"
      />
      <button
        class="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 cursor-pointer"
        @click="handleSearch"
      >
        검색
      </button>
      <div class="ml-auto flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        페이지 크기
        <select
          v-model="pageSize"
          class="rounded-lg border border-gray-200 px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          @change="onPageSizeChange"
        >
          <option :value="20">20</option>
          <option :value="50">50</option>
          <option :value="100">100</option>
        </select>
      </div>
    </div>

    <!-- 빈 발주서 상단 배너 -->
    <EmptyOrdersBanner
      :rows="emptyOrderRows"
      :expanded-set="expandedEmptyOrderIds"
      :items-by-partner-order-id="itemsByPartnerOrderId"
      :loading-it-ids="loadingItIds"
      @toggle="toggleEmptyOrderExpand"
      @add-shipment="openCreateModal"
      @open-proto="openProtoModal"
    />

    <!-- 메인 선적 리스트 -->
    <div class="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900/40">
      <div
        class="flex items-center gap-3 px-4 py-2 text-[11px] font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/40 border-b border-gray-200 dark:border-gray-700 uppercase tracking-wide"
      >
        <span class="w-4 shrink-0"></span>
        <span class="basis-56 shrink">아이템 / 협력사</span>
        <span class="basis-20 shrink-0">상태</span>
        <span class="basis-44 shrink">운송사 / 송장</span>
        <span class="basis-72 shrink-0 text-center">진행</span>
        <span class="basis-16 shrink-0 text-center">항목</span>
        <span class="basis-24 shrink-0 text-right">출고일</span>
      </div>

      <div v-if="loading" class="px-4 py-12 text-center text-gray-400 text-sm">
        불러오는 중...
      </div>
      <div v-else-if="flattenedRows.length === 0" class="px-4 py-12 text-center text-gray-400 text-sm">
        선적 데이터가 없습니다.
      </div>
      <template v-else>
        <template v-for="row in flattenedRows" :key="row.shipment.id">
          <ShipmentRow
            :row="row"
            :expanded="expandedShipmentIds.has(row.shipment.id)"
            class="border-b border-gray-100 dark:border-gray-700/60"
            @toggle="toggleShipmentExpand(row.shipment.id, row.estimate.itId)"
          />
          <ShipmentRowExpanded
            v-if="expandedShipmentIds.has(row.shipment.id)"
            :row="row"
            :partner-order-items="itemsForRow(row)"
            :items-loading="itemsLoadingForRow(row)"
            class="border-b border-gray-100 dark:border-gray-700/60"
            @edit="openEditModal(row)"
            @delete="openDeleteDialog(row)"
            @add-shipment="openCreateModal(row.partnerOrder.id)"
            @open-proto="openProtoModal(row.partnerOrder.id)"
          />
        </template>
      </template>
    </div>

    <!-- 페이지네이션 -->
    <div v-if="totalPages > 1" class="flex items-center justify-center gap-1 mt-6">
      <button
        :disabled="currentPage === 1"
        class="px-3 py-1.5 rounded text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        @click="goToPage(currentPage - 1)"
      >이전</button>
      <template v-for="page in totalPages" :key="page">
        <button
          v-if="page === 1 || page === totalPages || (page >= currentPage - 2 && page <= currentPage + 2)"
          class="px-3 py-1.5 rounded text-sm border"
          :class="page === currentPage
            ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white'
            : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700'"
          @click="goToPage(page)"
        >{{ page }}</button>
        <span
          v-else-if="page === currentPage - 3 || page === currentPage + 3"
          class="px-1 text-gray-400"
        >...</span>
      </template>
      <button
        :disabled="currentPage === totalPages"
        class="px-3 py-1.5 rounded text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
        @click="goToPage(currentPage + 1)"
      >다음</button>
    </div>

    <!-- 모달들 -->
    <ShipmentUpsertModal
      :is-open="upsertModalOpen"
      :mode="upsertMode"
      :partner-order-doc-id="upsertPartnerOrderDocId"
      :partner-order-name="upsertPartnerOrderName"
      :partner-order-items="upsertPartnerOrderItems"
      :sibling-shipments="upsertSiblingShipments"
      :shipment="upsertShipment"
      :items-loading="upsertItemsLoading"
      :submitting="upsertSubmitting"
      @close="closeUpsertModal"
      @submit="submitUpsert"
    />

    <ShipmentProtoModal
      :is-open="protoModalOpen"
      :partner-order-doc-id="protoPartnerOrderDocId"
      :partner-order-name="protoPartnerOrderName"
      @close="protoModalOpen = false"
    />

    <ShipmentDeleteDialog
      :is-open="deleteDialogOpen"
      :shipment="deleteShipment"
      :partner-order-items="deletePartnerOrderItems"
      :items-loading="deleteItemsLoading"
      :submitting="deleteSubmitting"
      @close="closeDeleteDialog"
      @confirm="confirmDelete"
    />
  </div>
</template>
