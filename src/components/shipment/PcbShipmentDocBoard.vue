<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useCurrentUser } from '../../composables/useCurrentUser'
import { useToast } from '../../composables/useToast'
import { statusStyle } from '../../utils/statusStyle'
import ShipmentPanel from './ShipmentPanel.vue'
import { getPcbShipmentBoard, createPcbShipment, deleteShipment } from '../../services/shipmentService'
import type { ProtoData, ProtoRole } from '../../views/Shipment.types'

// PCB 발주서 선적 보드 — 발주서=거래 1건이라 항목 배정 없이 선적 카드만 진행한다.
// 분할 선적(N건) 가능, 출고수량은 기록용. 진행 패널(ShipmentPanel)은 BOM 과 공용.
const props = defineProps<{
  pcbOrderDocId: number
  orderName?: string
  orderQty?: number | null
  // 마스터딜러: 이 발주서 트랙에서의 강제 역할(자기 발주서=PARTNER, 하위 발주서=ADMIN)
  forcedRole?: ProtoRole
}>()

const emit = defineEmits<{ changed: [] }>()

const { role, user } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')
const roleLabel = computed(() =>
  isAdmin.value ? '관리자' : role.value === 'MASTER_DEALER' ? '마스터딜러' : '협력사',
)

const { showToast } = useToast()

const shipments = ref<ProtoData[]>([])
const loading = ref(false)
const busy = ref(false)
const createQty = ref<number | ''>('')

const load = async () => {
  loading.value = true
  try {
    shipments.value = await getPcbShipmentBoard(props.pcbOrderDocId)
  } catch (e) {
    console.error('[PcbShipment] 보드 조회 실패', e)
    showToast('선적 정보를 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(() => props.pcbOrderDocId, () => {
  createQty.value = ''
  load()
})

// 패널 저장 시 보드 전체를 reload 하지 않고 해당 선적만 in-place 패치 — 형제 카드의 미저장 입력 보존
const onShipmentSaved = (updated: ProtoData) => {
  const i = shipments.value.findIndex((s) => s.id === updated.id)
  if (i >= 0) shipments.value[i] = { ...updated, shipQty: shipments.value[i].shipQty }
  emit('changed')
}

const doCreate = async () => {
  if (busy.value) return
  busy.value = true
  try {
    const qty = createQty.value === '' ? null : Math.max(0, Math.trunc(Number(createQty.value)))
    await createPcbShipment(props.pcbOrderDocId, qty)
    createQty.value = ''
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '선적 생성에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}

const removeShipment = async (shipmentId: number | null) => {
  if (shipmentId == null || busy.value) return
  if (!confirm('이 선적을 삭제합니다. 진행 이력과 첨부도 함께 삭제됩니다.')) return
  busy.value = true
  try {
    await deleteShipment(shipmentId)
    await load()
    emit('changed')
  } catch (e) {
    showToast((e as Error).message || '삭제에 실패했습니다', 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-4 text-gray-900 dark:text-gray-100">
    <!-- 헤더 -->
    <div class="flex items-center justify-between gap-2">
      <p v-if="orderName" class="text-sm font-medium text-gray-900 dark:text-white truncate m-0">
        {{ orderName }}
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
      <!-- 선적 생성 -->
      <div class="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-800/30 p-3 flex items-center gap-2 flex-wrap">
        <span class="text-xs text-gray-600 dark:text-gray-300">
          선적 생성<template v-if="orderQty != null"> — 발주 수량 {{ orderQty }}</template>
        </span>
        <input
          v-model="createQty"
          type="number" min="0" step="1"
          placeholder="출고수량 (선택)"
          class="w-32 rounded border border-gray-200 px-2 py-1 text-xs dark:border-gray-600 dark:bg-gray-800"
        />
        <button
          class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          :disabled="busy"
          @click="doCreate"
        >{{ shipments.length > 0 ? '분할 선적 추가' : '선적 생성' }}</button>
        <span v-if="shipments.length > 0" class="text-[11px] text-gray-400">수량을 나눠 보낼 때만 추가하세요.</span>
      </div>

      <!-- 선적 없음 -->
      <div v-if="shipments.length === 0" class="py-10 text-center text-sm text-gray-400">
        아직 선적이 없습니다. 선적을 생성해 진행을 시작하세요.
      </div>

      <!-- 선적 카드 -->
      <div
        v-for="s in shipments"
        :key="s.id ?? 0"
        class="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden"
      >
        <div class="px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2 flex-wrap">
          <span class="text-sm font-semibold">선적 #{{ s.id }}</span>
          <span class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium" :class="statusStyle(s.status)">{{ s.status }}</span>
          <span v-if="s.shipQty != null" class="text-xs text-gray-500 dark:text-gray-400">출고수량 {{ s.shipQty }}</span>
          <span class="ml-auto">
            <button
              class="text-[11px] text-gray-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              :disabled="busy"
              @click="removeShipment(s.id)"
            >삭제</button>
          </span>
        </div>
        <div class="px-4 py-3">
          <ShipmentPanel :shipment="s" :forced-role="forcedRole" @saved="onShipmentSaved" />
        </div>
      </div>
    </template>
  </div>
</template>
