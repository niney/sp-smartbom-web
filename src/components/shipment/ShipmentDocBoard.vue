<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useCurrentUser } from '../../composables/useCurrentUser'
import { useToast } from '../../composables/useToast'
import { statusStyle } from '../../utils/statusStyle'
import ShipmentPanel from './ShipmentPanel.vue'
import {
  getShipmentBoard,
  createShipment,
  reassignShipmentItems,
  deleteShipment,
} from '../../services/shipmentService'
import type { ShipmentBoard, BoardItem } from '../../services/shipmentService'
import type { ProtoData } from '../../views/Shipment.types'

const props = defineProps<{
  partnerOrderDocId: number
  partnerOrderName?: string
  // 마스터딜러: 이 발주서 트랙에서의 강제 역할(자기 POD=PARTNER, 하위 POD=ADMIN)
  forcedRole?: import('../../views/Shipment.types').ProtoRole
}>()

const emit = defineEmits<{ changed: [] }>()

const { role, user } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')
const roleLabel = computed(() => (isAdmin.value ? '관리자' : '협력사'))

const { showToast } = useToast()

const board = ref<ShipmentBoard>({ partnerOrderDocumentId: props.partnerOrderDocId, items: [], shipments: [] })
const loading = ref(false)
const busy = ref(false)

const load = async () => {
  loading.value = true
  try {
    board.value = await getShipmentBoard(props.partnerOrderDocId)
  } catch (e) {
    console.error('[Shipment] 보드 조회 실패', e)
    showToast('선적 정보를 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(() => props.partnerOrderDocId, () => {
  resetCreateSel()
  editingId.value = null
  editIds.value = []
  editShipQty.value = {}
  load()
})

// 패널 저장 시 보드 전체를 reload 하지 않고 해당 선적만 in-place 패치 — 형제 카드의 미저장 입력 보존
const onShipmentSaved = (updated: ProtoData) => {
  const i = board.value.shipments.findIndex((s) => s.id === updated.id)
  if (i >= 0) board.value.shipments[i] = updated
  emit('changed') // 좌측 목록 집계 갱신
}

// ────────────── 항목 그룹핑 ──────────────
const unassigned = computed(() => board.value.items.filter((i) => i.shipmentId == null))
const itemsOf = (shipmentId: number | null) => board.value.items.filter((i) => i.shipmentId === shipmentId)
const itemLabel = (i: BoardItem) =>
  [i.partName || '(부품명 없음)', i.manufacturerName].filter(Boolean).join(' · ')

// ────────────── 선적 생성 ──────────────
const createSelected = ref<number[]>([])
const resetCreateSel = () => { createSelected.value = [] }

const doCreate = async (ids: number[]) => {
  if (busy.value) return
  if (!ids.length) { showToast('항목을 선택하세요', 'error'); return }
  busy.value = true
  try {
    await createShipment(props.partnerOrderDocId, ids)
    resetCreateSel()
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '선적 생성에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}
const createFromSelected = () => doCreate(createSelected.value)
const createAll = () => doCreate(unassigned.value.map((i) => i.orderItemId))

// ────────────── 선적 삭제 ──────────────
const removeShipment = async (shipmentId: number | null) => {
  if (shipmentId == null || busy.value) return
  if (!confirm('이 선적을 삭제하고 배정 항목을 미배정으로 되돌립니다.')) return
  busy.value = true
  try {
    await deleteShipment(shipmentId)
    if (editingId.value === shipmentId) editingId.value = null
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '삭제에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}

// ────────────── 배정 편집(인라인) ──────────────
const editingId = ref<number | null>(null)
const editIds = ref<number[]>([])
const editShipQty = ref<Record<number, number | ''>>({})

const startEdit = (shipmentId: number | null) => {
  if (shipmentId == null) return
  editingId.value = shipmentId
  editIds.value = itemsOf(shipmentId).map((i) => i.orderItemId)
  // 모든 항목의 현재 출고수량을 프리필 — 다른 선적에서 가져와도(steal) 기존 값이 보존되도록
  const q: Record<number, number | ''> = {}
  for (const i of board.value.items) q[i.orderItemId] = i.shipQty ?? ''
  editShipQty.value = q
}
const cancelEdit = () => { editingId.value = null }

const otherShipmentOf = (i: BoardItem, currentId: number) =>
  i.shipmentId != null && i.shipmentId !== currentId ? i.shipmentId : null

const saveEdit = async (shipmentId: number | null) => {
  if (shipmentId == null || busy.value) return
  if (!editIds.value.length) {
    showToast('최소 1개 항목을 배정하세요. 비우려면 선적을 삭제하세요.', 'error')
    return
  }
  busy.value = true
  try {
    // 체크된 항목 전체를 전송(빈칸은 null로 명시 → 출고수량 비우기 가능). 정수·음수 가드.
    const shipQty: Record<number, number | null> = {}
    for (const id of editIds.value) {
      const v = editShipQty.value[id]
      shipQty[id] = v === '' || v == null ? null : Math.max(0, Math.trunc(Number(v)))
    }
    await reassignShipmentItems(shipmentId, editIds.value, shipQty)
    editingId.value = null
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '배정 변경에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-4 text-gray-900 dark:text-gray-100">
    <!-- 헤더 -->
    <div class="flex items-center justify-between gap-2">
      <p v-if="partnerOrderName" class="text-sm font-medium text-gray-900 dark:text-white truncate m-0">
        {{ partnerOrderName }}
      </p>
      <span v-else />
      <span
        class="text-[11px] font-medium px-2 py-1 rounded-full shrink-0"
        :class="isAdmin
          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'"
      >
        현재 로그인: {{ roleLabel }}<span v-if="user?.mbName"> ({{ user.mbName }})</span>
      </span>
    </div>

    <div v-if="loading" class="py-10 text-center text-sm text-gray-400">불러오는 중...</div>

    <template v-else>
      <!-- 미배정 항목 -->
      <div
        v-if="unassigned.length"
        class="rounded-lg border border-amber-200 dark:border-amber-700/50 bg-amber-50/50 dark:bg-amber-900/10 p-3"
      >
        <div class="flex items-center justify-between gap-2 mb-2">
          <span class="text-xs font-medium text-amber-700 dark:text-amber-300">
            ⚠ 미배정 항목 {{ unassigned.length }}건 — 아직 선적에 담기지 않았습니다.
          </span>
        </div>
        <ul class="space-y-1 mb-2 max-h-48 overflow-auto">
          <li v-for="i in unassigned" :key="i.orderItemId" class="flex items-center gap-2 text-sm">
            <input type="checkbox" :value="i.orderItemId" v-model="createSelected" class="cursor-pointer" />
            <span class="flex-1 min-w-0 truncate">{{ itemLabel(i) }}</span>
            <span class="text-xs text-gray-500 dark:text-gray-400 shrink-0">{{ i.qty ?? '-' }}개</span>
          </li>
        </ul>
        <div class="flex items-center gap-2">
          <button
            class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            :disabled="busy || createSelected.length === 0"
            @click="createFromSelected"
          >선택 {{ createSelected.length }}건으로 선적 생성</button>
          <button
            class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
            :disabled="busy"
            @click="createAll"
          >전체로 선적 생성</button>
        </div>
      </div>

      <!-- 선적 없음 -->
      <div
        v-if="board.shipments.length === 0 && unassigned.length === 0"
        class="py-10 text-center text-sm text-gray-400"
      >발주 항목이 없습니다.</div>

      <!-- 선적 카드 -->
      <div
        v-for="s in board.shipments"
        :key="s.id ?? 0"
        class="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden"
      >
        <!-- 카드 헤더 -->
        <div class="px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2 flex-wrap">
          <span class="text-sm font-semibold">선적 #{{ s.id }}</span>
          <span class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium" :class="statusStyle(s.status)">{{ s.status }}</span>
          <span class="text-xs text-gray-500 dark:text-gray-400">항목 {{ s.assignedItemIds.length }}건</span>
          <span class="ml-auto flex items-center gap-2">
            <button
              class="text-[11px] text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 cursor-pointer"
              :disabled="busy"
              @click="editingId === s.id ? cancelEdit() : startEdit(s.id)"
            >{{ editingId === s.id ? '편집 취소' : '항목 편집' }}</button>
            <button
              class="text-[11px] text-gray-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              :disabled="busy"
              @click="removeShipment(s.id)"
            >삭제</button>
          </span>
        </div>

        <div class="px-4 py-3 space-y-3">
          <!-- 배정 항목: 편집 모드 -->
          <div v-if="editingId === s.id" class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <div class="text-[11px] text-gray-500 dark:text-gray-400 mb-2">항목 선택 (다른 선적의 항목을 체크하면 이 선적으로 가져옵니다)</div>
            <ul class="space-y-1.5 max-h-56 overflow-auto mb-2">
              <li v-for="i in board.items" :key="i.orderItemId" class="flex items-center gap-2 text-sm">
                <input type="checkbox" :value="i.orderItemId" v-model="editIds" class="cursor-pointer" />
                <span class="flex-1 min-w-0 truncate">{{ itemLabel(i) }}</span>
                <span
                  v-if="otherShipmentOf(i, s.id!)"
                  class="shrink-0 text-[10px] text-amber-600 dark:text-amber-400"
                >→ 선적 #{{ otherShipmentOf(i, s.id!) }}</span>
                <span class="text-xs text-gray-400 shrink-0">{{ i.qty ?? '-' }}개</span>
                <input
                  v-if="editIds.includes(i.orderItemId)"
                  v-model="editShipQty[i.orderItemId]"
                  type="number" min="0" step="1" placeholder="출고수량"
                  class="w-20 shrink-0 rounded border border-gray-200 px-1.5 py-0.5 text-xs dark:border-gray-600 dark:bg-gray-800"
                />
              </li>
            </ul>
            <div class="flex justify-end gap-2">
              <button class="rounded-lg border border-gray-200 px-3 py-1 text-xs hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer" @click="cancelEdit">취소</button>
              <button class="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer" :disabled="busy || editIds.length === 0" @click="saveEdit(s.id)">배정 저장</button>
            </div>
          </div>

          <!-- 배정 항목: 읽기 -->
          <div v-else-if="itemsOf(s.id).length" class="flex flex-wrap gap-1.5">
            <span
              v-for="i in itemsOf(s.id)"
              :key="i.orderItemId"
              class="inline-flex items-center gap-1 rounded-full bg-gray-100 dark:bg-gray-700/60 px-2 py-0.5 text-[11px]"
            >
              {{ itemLabel(i) }}
              <span class="text-gray-400">· {{ i.shipQty != null ? `출고 ${i.shipQty}` : `${i.qty ?? '-'}개` }}</span>
            </span>
          </div>
          <div v-else class="text-xs text-gray-400">배정된 항목 없음</div>

          <!-- 진행 패널 -->
          <ShipmentPanel :shipment="s" :forced-role="forcedRole" @saved="onShipmentSaved" />
        </div>
      </div>
    </template>
  </div>
</template>
