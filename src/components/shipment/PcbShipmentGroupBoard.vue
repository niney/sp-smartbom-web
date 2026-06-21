<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useCurrentUser } from '../../composables/useCurrentUser'
import { useToast } from '../../composables/useToast'
import { statusStyle } from '../../utils/statusStyle'
import ShipmentPanel from './ShipmentPanel.vue'
import {
  getShipmentGroupBoard,
  createGroupShipment,
  reassignGroupShipmentDocs,
  deleteGroupShipment,
  deleteShipmentGroup,
  removeGroupOrder,
  type ShipmentGroupBoard,
} from '../../services/shipmentService'
import type { ProtoData, ProtoRole } from '../../views/Shipment.types'
import type { PcbPartnerOrderDoc } from '../../types/pcbPartnerOrderDoc'
import { destinationLabelOf } from '../../types/pcbPartnerOrderDoc'
import { resolveFileName } from '../../types/pcbCart'

// 선적 그룹 보드 — 멤버 발주서(여러 견적건)를 물리 선적(1~N)에 배정해 6단계로 진행한다.
// 구조 작업(선적 생성/배정/삭제)은 보내는측만. 6단계 진행 패널(ShipmentPanel)은 BOM/PCB 공용.
const props = defineProps<{ groupId: number; readonly?: boolean }>()
const emit = defineEmits<{ changed: []; deleted: [] }>()

const { role, user } = useCurrentUser()
const { showToast } = useToast()
const myMbNo = computed(() => user.value?.mbNo ?? null)
const isAdmin = computed(() => role.value === 'ADMIN')

const board = ref<ShipmentGroupBoard | null>(null)
const loading = ref(false)
const busy = ref(false)
// [부분 선적 보류] PCB는 그룹=물류 단위라 부분 선적 가능성이 낮아 화면에서 숨김. 추후 필요 시 복구.
// const selectedDocIds = ref<Set<number>>(new Set())

const group = computed(() => board.value?.group ?? null)
const docs = computed<PcbPartnerOrderDoc[]>(() => board.value?.docs ?? [])
const shipments = computed<ProtoData[]>(() => board.value?.shipments ?? [])
const unassigned = computed(() => docs.value.filter((d) => d.shipmentId == null))

// 받는측이면 관리자측(ADMIN), 보내는측이면 협력사측(PARTNER)
const forcedRole = computed<ProtoRole>(() => {
  if (isAdmin.value) return 'ADMIN'
  if (group.value && myMbNo.value === group.value.receiverMbNo) return 'ADMIN'
  return 'PARTNER'
})
const canManage = computed(
  () => !props.readonly && !isAdmin.value && !!group.value && myMbNo.value === group.value.senderMbNo,
)

const receiverLabel = computed(() => {
  const g = group.value
  if (!g) return ''
  return g.receiverMbNo === 0 ? '관리자(SamplePCB)' : g.receiverCompanyName || `#${g.receiverMbNo}`
})
const senderLabel = computed(() => {
  const g = group.value
  if (!g) return ''
  return g.senderCompanyName || g.senderName || `#${g.senderMbNo}`
})

const docName = (d: PcbPartnerOrderDoc) =>
  `Q${d.itId}${d.file ? ' · ' + resolveFileName(d.file) : d.itName ? ' · ' + d.itName : ''}`
const docsForShipment = (sid: number | null) => docs.value.filter((d) => d.shipmentId === sid)

const load = async () => {
  loading.value = true
  try {
    board.value = await getShipmentGroupBoard(props.groupId)
    // selectedDocIds.value = new Set() // [부분 선적 보류]
  } catch (e) {
    console.error('[PcbShipmentGroup] 보드 조회 실패', e)
    showToast((e as Error).message || '선적 정보를 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => props.groupId, load)

// [부분 선적 보류] 발주서 개별 선택 토글 — 추후 부분 선적 복구 시 사용
// const toggleDoc = (id: number) => {
//   const s = new Set(selectedDocIds.value)
//   if (s.has(id)) s.delete(id)
//   else s.add(id)
//   selectedDocIds.value = s
// }

const createShipmentFrom = async (docIds: number[]) => {
  if (!docIds.length || busy.value) return
  busy.value = true
  try {
    await createGroupShipment(props.groupId, docIds)
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '선적 생성에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}
// const createFromSelected = () => createShipmentFrom([...selectedDocIds.value]) // [부분 선적 보류]
const createFromAll = () => createShipmentFrom(unassigned.value.map((d) => d.id))

const unassignDoc = async (shipmentId: number | null, docId: number) => {
  if (shipmentId == null || busy.value) return
  busy.value = true
  try {
    const remaining = docsForShipment(shipmentId)
      .filter((d) => d.id !== docId)
      .map((d) => d.id)
    await reassignGroupShipmentDocs(shipmentId, remaining)
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '배정 변경에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}

const removeShipment = async (shipmentId: number | null) => {
  if (shipmentId == null || busy.value) return
  if (!confirm('이 선적을 삭제합니다. 진행 이력·첨부가 삭제되고 배정 발주서는 미배정으로 돌아갑니다.')) return
  busy.value = true
  try {
    await deleteGroupShipment(shipmentId)
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '삭제에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}

// 그룹 통째 해제 — 묶인 발주서 전부 미배치 풀로 복귀 (선적 0건일 때만, 보내는측)
const dissolveGroup = async () => {
  if (busy.value || shipments.value.length > 0) return
  if (!confirm(`이 그룹을 해제합니다. 묶인 발주서 ${docs.value.length}건이 미배치로 돌아갑니다.`)) return
  busy.value = true
  try {
    await deleteShipmentGroup(props.groupId)
    emit('deleted')
  } catch (e) {
    showToast((e as Error).message || '그룹 해제에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}

// 발주서 1건만 그룹에서 빼기 — 미배치 풀로 복귀 (보내는측)
const removeFromGroup = async (docId: number) => {
  if (busy.value) return
  busy.value = true
  try {
    await removeGroupOrder(props.groupId, docId)
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '발주서 제거에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}

// 패널 저장 시 해당 선적만 in-place 패치 — 형제 카드 미저장 입력/배정 보존
const onShipmentSaved = (updated: ProtoData) => {
  if (!board.value) return
  const i = board.value.shipments.findIndex((s) => s.id === updated.id)
  if (i >= 0) {
    board.value.shipments[i] = {
      ...updated,
      assignedItemIds: board.value.shipments[i].assignedItemIds,
    }
  }
  emit('changed')
}
</script>

<template>
  <div class="space-y-4 text-gray-900 dark:text-gray-100">
    <div v-if="loading" class="py-10 text-center text-sm text-gray-400">불러오는 중...</div>

    <template v-else-if="group">
      <!-- 헤더 -->
      <div class="flex items-start justify-between gap-2 flex-wrap">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-gray-900 dark:text-white truncate m-0">
            {{ group.title || `${senderLabel} → ${receiverLabel}` }}
          </p>
          <p class="text-[11px] text-gray-500 dark:text-gray-400 m-0 mt-0.5">
            {{ senderLabel }} → {{ receiverLabel }}
            <span v-if="group.destinationCountry" class="ml-0.5 rounded bg-teal-100 px-1 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" title="직송 목적지">{{ destinationLabelOf(group.destinationCountry) }}</span>
            · 견적건 {{ group.memberCount }} · 선적 {{ group.shipmentCount }}
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span
            class="text-[11px] font-medium px-2 py-1 rounded-full"
            :class="forcedRole === 'ADMIN'
              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'"
          >
            내 역할: {{ forcedRole === 'ADMIN' ? '받는측(관리자측)' : '보내는측(협력사측)' }}
          </span>
          <button
            v-if="canManage"
            class="text-[11px] font-medium px-2 py-1 rounded-lg border cursor-pointer disabled:cursor-not-allowed"
            :class="shipments.length === 0
              ? 'border-red-200 text-red-600 hover:bg-red-50 dark:border-red-800/60 dark:text-red-400 dark:hover:bg-red-900/20'
              : 'border-gray-200 text-gray-300 dark:border-gray-700 dark:text-gray-600'"
            :disabled="busy || shipments.length > 0"
            :title="shipments.length > 0 ? '선적이 있어 해제할 수 없습니다. 먼저 아래 선적을 삭제하세요.' : '그룹을 해제하고 묶인 발주서를 미배치로 되돌립니다'"
            @click="dissolveGroup"
          >그룹 해제</button>
        </div>
      </div>

      <!-- 미배정 발주서 풀 -->
      <div class="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-800/30 p-3">
        <div class="flex items-center gap-2 mb-2 flex-wrap">
          <span class="text-xs font-semibold text-gray-700 dark:text-gray-200">미배정 발주서 {{ unassigned.length }}</span>
          <template v-if="canManage && unassigned.length">
            <button
              class="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              :disabled="busy"
              @click="createFromAll"
            >전체로 선적 생성</button>
            <!-- [부분 선적 보류] 선택 N건으로 선적 생성 — PCB는 그룹=물류 단위라 숨김. 추후 복구 시 위 selectedDocIds/createFromSelected와 함께 해제
            <button
              class="rounded border border-indigo-300 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 cursor-pointer dark:border-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-900/30"
              :disabled="busy || selectedDocIds.size === 0"
              @click="createFromSelected"
            >선택 {{ selectedDocIds.size }}건으로 선적 생성</button>
            -->
          </template>
        </div>
        <div v-if="unassigned.length === 0" class="text-[11px] text-gray-400 py-1">
          모든 발주서가 선적에 배정되었습니다.
        </div>
        <ul v-else class="space-y-1">
          <li
            v-for="d in unassigned"
            :key="d.id"
            class="flex items-center gap-2 text-xs"
          >
            <!-- [부분 선적 보류] 발주서 개별 선택 체크박스 — 추후 복구 시 해제
            <input
              v-if="canManage"
              type="checkbox"
              :checked="selectedDocIds.has(d.id)"
              class="cursor-pointer"
              @change="toggleDoc(d.id)"
            />
            -->
            <span class="truncate">{{ docName(d) }}</span>
            <span v-if="d.destinationCountry" class="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" title="직송 목적지">{{ destinationLabelOf(d.destinationCountry) }}</span>
            <span class="text-[10px] text-gray-400 shrink-0">{{ d.partnerCompanyName || d.partnerName }}</span>
            <button
              v-if="canManage"
              class="ml-auto shrink-0 text-[10px] text-gray-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              :disabled="busy"
              title="그룹에서 빼기 (미배치로)"
              @click="removeFromGroup(d.id)"
            >그룹에서 빼기</button>
          </li>
        </ul>
      </div>

      <!-- 선적 카드 -->
      <div v-if="shipments.length === 0" class="py-8 text-center text-sm text-gray-400">
        아직 선적이 없습니다.<span v-if="canManage"> 위에서 발주서를 골라 선적을 생성하세요.</span>
      </div>

      <div
        v-for="s in shipments"
        :key="s.id ?? 0"
        class="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden"
      >
        <div class="px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2 flex-wrap">
          <span class="text-sm font-semibold">선적 #{{ s.id }}</span>
          <span
            v-if="s.mode === 'domestic'"
            class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300"
          >국내{{ s.domesticCountry ? ' · ' + s.domesticCountry : '' }}</span>
          <span class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium" :class="statusStyle(s.status)">{{ s.status }}</span>
          <span class="text-[11px] text-gray-500 dark:text-gray-400">발주서 {{ docsForShipment(s.id).length }}</span>
          <span v-if="canManage" class="ml-auto">
            <button
              class="text-[11px] text-gray-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              :disabled="busy"
              @click="removeShipment(s.id)"
            >선적 삭제</button>
          </span>
        </div>

        <!-- 배정 발주서 칩 -->
        <div class="px-4 pt-3 flex flex-wrap gap-1.5">
          <span
            v-for="d in docsForShipment(s.id)"
            :key="d.id"
            class="inline-flex items-center gap-1 rounded-full bg-gray-100 dark:bg-gray-700/60 px-2 py-0.5 text-[11px]"
          >
            {{ docName(d) }}
            <button
              v-if="canManage"
              class="text-gray-400 hover:text-red-600 cursor-pointer"
              :disabled="busy"
              title="미배정으로"
              @click="unassignDoc(s.id, d.id)"
            >✕</button>
          </span>
        </div>

        <div class="px-4 py-3">
          <ShipmentPanel
            :shipment="s"
            :forced-role="forcedRole"
            :enable-invoice-gen="canManage"
            :readonly="readonly"
            @saved="onShipmentSaved"
          />
        </div>
      </div>
    </template>

    <div v-else class="py-10 text-center text-sm text-gray-400">선적 그룹을 찾을 수 없습니다.</div>
  </div>
</template>
