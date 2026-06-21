<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useCurrentUser } from '../composables/useCurrentUser'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import PcbShipmentGroupBoard from '../components/shipment/PcbShipmentGroupBoard.vue'
import { resolveFileName } from '../types/pcbCart'
import type { PcbPartnerOrderDoc } from '../types/pcbPartnerOrderDoc'
import { senderLabelOf, destinationLabelOf } from '../types/pcbPartnerOrderDoc'
import {
  getShipmentGroups,
  getRelayShipmentGroups,
  getShipmentPool,
  createShipmentGroup,
  createGroupShipment,
  type ShipmentGroup,
} from '../services/shipmentService'

// PCB 물류/선적 — 여러 견적건(발주서)을 "선적 그룹"으로 묶어 한 번에 진행한다.
// 보내는측(협력사/하위/마스터딜러)이 미배치 풀에서 골라 그룹을 만들고, 받는측(관리자/마스터딜러)은 진행한다.
// MD는 입고(받는측)/출고(보내는측)가 분리된 별도 라우트로 진입한다(track prop). 협력사/관리자는 track 없음.
// relay: 마스터딜러 중계 물류 뷰(읽기전용) — parent=나 발주서가 담긴 그룹을 열람만.
const props = defineProps<{ track?: 'inbound' | 'outbound'; relay?: boolean }>()
const { role, user } = useCurrentUser()
const { showToast } = useToast()
const isAdmin = computed(() => role.value === 'ADMIN')
const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')
const myMbNo = computed(() => user.value?.mbNo ?? null)
// MD 트랙별 섹션 노출 — track 없으면(방어적) 둘 다
const showOutbound = computed(() => isMasterDealer.value && props.track !== 'inbound')
const showInbound = computed(() => isMasterDealer.value && props.track !== 'outbound')
// 미배치 풀(보내는측) — 협력사는 항상, MD는 출고일 때만, 관리자는 없음
const hasPool = computed(() => !props.relay && !isAdmin.value && (!isMasterDealer.value || props.track !== 'inbound'))
const roleLabel = computed(() =>
  isAdmin.value ? '관리자' : isMasterDealer.value ? '마스터딜러' : '협력사',
)
// MD 트랙별 화면 제목 — 협력사/관리자는 기존 '물류/선적'
const pageTitle = computed(() =>
  props.relay ? '중계 물류 현황' : props.track === 'inbound' ? '입고 (하위에서 받기)' : props.track === 'outbound' ? '출고 (관리자에 보내기)' : '물류/선적',
)

const loading = ref(false)
const groups = ref<ShipmentGroup[]>([])
const pool = ref<PcbPartnerOrderDoc[]>([])

// 마스터딜러 두 트랙: 출고(보내는측=나) / 입고(받는측=나)
const outboundGroups = computed(() =>
  isMasterDealer.value ? groups.value.filter((g) => g.senderMbNo === myMbNo.value) : [],
)
const inboundGroups = computed(() =>
  isMasterDealer.value ? groups.value.filter((g) => g.receiverMbNo === myMbNo.value) : [],
)
const flatGroups = computed(() => (isMasterDealer.value && !props.relay ? [] : groups.value))

const listCountLabel = computed(() => `선적 그룹 ${groups.value.length}건`)

const fetchAll = async () => {
  loading.value = true
  try {
    const fetchGroups = props.relay ? getRelayShipmentGroups : getShipmentGroups
    const tasks: Promise<unknown>[] = [fetchGroups('PCB').then((g) => (groups.value = g))]
    if (hasPool.value) tasks.push(getShipmentPool('PCB').then((p) => (pool.value = p)))
    await Promise.all(tasks)
  } catch (e) {
    console.error('PCB 선적 그룹 조회 실패:', e)
    showToast((e as Error).message || '목록을 불러오지 못했습니다', 'error')
  } finally {
    loading.value = false
  }
}

// ───────────── 그룹 표시 ─────────────
const groupSubtitle = (g: ShipmentGroup) => {
  const sender = g.senderCompanyName || g.senderName || `#${g.senderMbNo}`
  const receiver = g.receiverMbNo === 0 ? 'SamplePCB' : g.receiverCompanyName || `#${g.receiverMbNo}`
  return `${sender} → ${receiver}`
}
const groupTitleText = (g: ShipmentGroup) =>
  g.title || (g.itNames && g.itNames.length ? g.itNames.slice(0, 2).join(', ') + (g.itNames.length > 2 ? ` 외 ${g.itNames.length - 2}` : '') : `그룹 #${g.id}`)
const statusBadgeClass = (s: string) =>
  s === '완료'
    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
    : s === '진행중'
      ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
      : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'

// ───────────── 미배치 풀 → 그룹 생성 ─────────────
const poolSelected = ref<Set<number>>(new Set())
const newTitle = ref('')
const creating = ref(false)
const poolReceiverLabel = (d: PcbPartnerOrderDoc) => senderLabelOf(d) // 받는측 = parent
const poolDocName = (d: PcbPartnerOrderDoc) =>
  `Q${d.itId}${d.file ? ' · ' + resolveFileName(d.file) : d.itName ? ' · ' + d.itName : ''}`

// 출고 게이팅 — 백엔드가 계산한 outboundReady 기준(입고 배송완료 or 입고없음+생산완료).
// 풀에는 표시하되 미완료 건은 dimmed + 선택 차단. (구 백엔드 호환: 필드 없으면 생산완료로 폴백)
const PRODUCTION_DONE = '생산완료'
const isShippable = (d: PcbPartnerOrderDoc) => d.outboundReady ?? (d.status === PRODUCTION_DONE)
// 게이팅 사유 — MD 출고는 입고 대기, 그 외(협력사)는 발주 처리중
const notReadyBadge = computed(() => (props.track === 'outbound' ? '입고 대기중' : '발주 처리중'))
const notReadyToast = computed(() =>
  props.track === 'outbound'
    ? '입고가 완료되어야 출고할 수 있습니다. 먼저 입고(하위에서 받기)를 완료하세요.'
    : '발주가 처리중입니다. 생산완료 후 선적할 수 있습니다.',
)
// 선적 가능 발주서를 위로 정렬
const sortedPool = computed(() =>
  [...pool.value].sort((a, b) => Number(isShippable(b)) - Number(isShippable(a))),
)

const togglePool = (id: number) => {
  const d = pool.value.find((x) => x.id === id)
  if (d && !isShippable(d)) {
    showToast(notReadyToast.value, 'error')
    return
  }
  const s = new Set(poolSelected.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  poolSelected.value = s
}

const createGroup = async () => {
  const ids = [...poolSelected.value]
  if (!ids.length || creating.value) return
  const selected = pool.value.filter((d) => ids.includes(d.id))
  if (selected.some((d) => !isShippable(d))) {
    showToast(notReadyToast.value, 'error')
    return
  }
  const receivers = new Set(selected.map((d) => d.parentMbNo))
  if (receivers.size > 1) {
    showToast('받는측이 같은 발주서만 한 그룹으로 묶을 수 있습니다', 'error')
    return
  }
  creating.value = true
  try {
    const g = await createShipmentGroup(ids, newTitle.value || null)
    // PCB는 그룹=물류 단위라 부분 선적 가능성이 낮다 → 그룹 생성 직후 묶인 발주서 전체로 선적을 바로 생성한다.
    // (부분 선적이 필요하면 그룹 보드의 미배정 풀에서 '전체로 선적 생성'으로 재생성 가능)
    try {
      await createGroupShipment(g.id, ids)
    } catch (e) {
      // 자동 선적 생성 실패해도 그룹 생성 자체는 성공 — 보드에서 수동으로 선적을 만들 수 있다.
      console.error('그룹 생성 후 전체 선적 자동 생성 실패:', e)
      showToast((e as Error).message || '그룹은 생성됐지만 선적 자동 생성에 실패했습니다. 보드에서 생성하세요.', 'error')
    }
    poolSelected.value = new Set()
    newTitle.value = ''
    await fetchAll()
    selectedGroupId.value = g.id
  } catch (e) {
    showToast((e as Error).message || '그룹 생성에 실패했습니다', 'error')
  } finally {
    creating.value = false
  }
}

// ───────────── 선택 ─────────────
const selectedGroupId = ref<number | null>(null)
const onBoardChanged = () => fetchAll()
const onGroupDeleted = () => {
  selectedGroupId.value = null
  fetchAll()
}

onMounted(fetchAll)

// 입고↔출고 전환 시 같은 컴포넌트가 재사용되므로 우측 패널·풀 선택을 초기화하고 데이터를 새로 불러온다.
watch(
  () => props.track,
  () => {
    selectedGroupId.value = null
    poolSelected.value = new Set()
    fetchAll()
  },
)
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="flex items-center justify-between mb-2 gap-3 flex-wrap">
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">{{ pageTitle }}</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">PCB</span>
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
    <p class="text-xs text-gray-500 dark:text-gray-400 mb-4">
      <template v-if="props.relay">내가 중개한 견적건의 <b>물류 진행 상황</b>을 열람합니다(읽기전용). 실제 진행은 협력사·관리자가 합니다.</template>
      <template v-else-if="props.track === 'inbound'">하위 협력사가 보낸 <b>입고 선적 그룹</b>을 열어 수령확인(배송완료)까지 진행합니다.</template>
      <template v-else-if="props.track === 'outbound'"><b>입고가 완료된</b> 견적건을 모아 <b>출고 선적 그룹</b>으로 묶어 관리자에게 보냅니다.</template>
      <template v-else-if="isMasterDealer">여러 견적건을 <b>선적 그룹</b>으로 묶어 진행합니다. 하위에서 받는 <b>입고</b> 그룹, 관리자에 보내는 <b>출고</b> 그룹을 각각 다룹니다.</template>
      <template v-else-if="isAdmin">협력사/마스터딜러가 보낸 <b>선적 그룹</b>을 열어 선적·통관·완료를 진행합니다.</template>
      <template v-else>발주된 견적건을 모아 <b>선적 그룹</b>으로 묶고, 그룹 단위로 선적을 진행합니다.</template>
    </p>

    <!-- 2분할: 좌(풀+그룹목록) / 우(그룹 보드) -->
    <div class="flex gap-4 items-start">
      <div class="w-[400px] shrink-0 space-y-4">
        <!-- 미배치 풀 → 그룹 생성 (보내는측) -->
        <div v-if="hasPool" class="rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-900/10 overflow-hidden">
          <div class="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 border-b border-indigo-100 dark:border-indigo-800/50">
            미배치 발주서 {{ pool.length }} · 모아서 그룹 만들기
          </div>
          <div v-if="pool.length === 0" class="px-4 py-6 text-center text-[11px] text-gray-400">
            그룹에 담을 발주서가 없습니다.
          </div>
          <template v-else>
            <ul class="max-h-52 overflow-auto divide-y divide-indigo-100/70 dark:divide-indigo-800/40">
              <li
                v-for="d in sortedPool"
                :key="d.id"
                class="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-indigo-100/40 dark:hover:bg-indigo-900/20"
                :class="isShippable(d) ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'"
                @click="togglePool(d.id)"
              >
                <input type="checkbox" :checked="poolSelected.has(d.id)" :disabled="!isShippable(d)" class="cursor-pointer" @click.stop="togglePool(d.id)" />
                <span class="flex-1 min-w-0 truncate text-gray-800 dark:text-gray-100">{{ poolDocName(d) }}</span>
                <span v-if="d.destinationCountry" class="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" title="직송 목적지">{{ destinationLabelOf(d.destinationCountry) }}</span>
                <span v-if="!isShippable(d)" class="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">{{ notReadyBadge }}</span>
                <span class="text-[10px] text-gray-400 dark:text-gray-500 shrink-0">→ {{ poolReceiverLabel(d) }}</span>
              </li>
            </ul>
            <div class="p-3 flex items-center gap-2 border-t border-indigo-100 dark:border-indigo-800/50">
              <input
                v-model="newTitle"
                type="text"
                placeholder="그룹명 (선택)"
                class="flex-1 min-w-0 rounded border border-gray-200 px-2 py-1 text-xs text-gray-900 placeholder-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-500"
              />
              <button
                class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                :disabled="creating || poolSelected.size === 0"
                @click="createGroup"
              >{{ poolSelected.size > 0 ? `${poolSelected.size}건 그룹 만들기` : '그룹 만들기' }}</button>
            </div>
          </template>
        </div>

        <!-- 그룹 목록 -->
        <div class="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900/40">
          <div class="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/40 border-b border-gray-200 dark:border-gray-700">
            {{ listCountLabel }}
          </div>
          <div v-if="loading" class="px-4 py-12 text-center text-sm text-gray-400">불러오는 중...</div>
          <div v-else-if="groups.length === 0" class="px-4 py-12 text-center text-sm text-gray-400">선적 그룹이 없습니다.</div>

          <!-- 마스터딜러: 출고 / 입고 두 트랙 (중계 뷰는 평면 목록) -->
          <div v-else-if="isMasterDealer && !relay" class="max-h-[calc(100vh-360px)] overflow-auto">
            <template v-if="showOutbound">
            <div class="px-3 py-1.5 bg-amber-50 dark:bg-amber-900/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300 sticky top-0 z-10">② 관리자에 보내기 (출고)</div>
            <button
              v-for="g in outboundGroups"
              :key="g.id"
              class="w-full text-left px-3 py-2 border-b border-gray-100 dark:border-gray-700/60 hover:bg-gray-50 dark:hover:bg-gray-800/40 cursor-pointer"
              :class="[
                g.myTurn ? 'shadow-[inset_4px_0_0_0_#6366f1]' : '',
                selectedGroupId === g.id
                  ? 'bg-indigo-100 dark:bg-indigo-900/40'
                  : (g.myTurn ? 'bg-indigo-50 dark:bg-indigo-500/20' : ''),
              ]"
              @click="selectedGroupId = g.id"
            >
              <div class="flex items-center gap-2">
                <span class="flex-1 min-w-0 truncate text-xs font-semibold text-gray-800 dark:text-gray-100">{{ groupTitleText(g) }}</span>
                <span v-if="g.destinationCountry" class="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" title="직송 목적지">{{ destinationLabelOf(g.destinationCountry) }}</span>
                <span class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium" :class="statusBadgeClass(g.status)">{{ g.status }}</span>
                <span v-if="g.myTurn" class="shrink-0 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-indigo-500" title="처리할 차례">⚡ 내 차례</span>
              </div>
              <div class="text-[10px] text-gray-400 mt-0.5 truncate">{{ groupSubtitle(g) }} · 견적건 {{ g.memberCount }} · 선적 {{ g.doneCount }}/{{ g.shipmentCount }}</div>
            </button>
            <div v-if="outboundGroups.length === 0" class="px-3 py-2 text-[11px] text-gray-400">출고 그룹 없음</div>
            </template>

            <template v-if="showInbound">
            <div class="px-3 py-1.5 bg-sky-50 dark:bg-sky-900/15 text-[10px] font-semibold text-sky-700 dark:text-sky-300 sticky top-0 z-10">① 하위에서 받기 (입고)</div>
            <button
              v-for="g in inboundGroups"
              :key="g.id"
              class="w-full text-left px-3 py-2 border-b border-gray-100 dark:border-gray-700/60 hover:bg-gray-50 dark:hover:bg-gray-800/40 cursor-pointer"
              :class="[
                g.myTurn ? 'shadow-[inset_4px_0_0_0_#6366f1]' : '',
                selectedGroupId === g.id
                  ? 'bg-indigo-100 dark:bg-indigo-900/40'
                  : (g.myTurn ? 'bg-indigo-50 dark:bg-indigo-500/20' : ''),
              ]"
              @click="selectedGroupId = g.id"
            >
              <div class="flex items-center gap-2">
                <span class="flex-1 min-w-0 truncate text-xs font-semibold text-gray-800 dark:text-gray-100">{{ groupTitleText(g) }}</span>
                <span v-if="g.destinationCountry" class="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" title="직송 목적지">{{ destinationLabelOf(g.destinationCountry) }}</span>
                <span class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium" :class="statusBadgeClass(g.status)">{{ g.status }}</span>
                <span v-if="g.myTurn" class="shrink-0 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-indigo-500" title="처리할 차례">⚡ 내 차례</span>
              </div>
              <div class="text-[10px] text-gray-400 mt-0.5 truncate">{{ groupSubtitle(g) }} · 견적건 {{ g.memberCount }} · 선적 {{ g.doneCount }}/{{ g.shipmentCount }}</div>
            </button>
            <div v-if="inboundGroups.length === 0" class="px-3 py-2 text-[11px] text-gray-400">입고 그룹 없음</div>
            </template>
          </div>

          <!-- 협력사/관리자: 평면 목록 -->
          <div v-else class="max-h-[calc(100vh-360px)] overflow-auto">
            <button
              v-for="g in flatGroups"
              :key="g.id"
              class="w-full text-left px-3 py-2 border-b border-gray-100 dark:border-gray-700/60 hover:bg-gray-50 dark:hover:bg-gray-800/40 cursor-pointer"
              :class="[
                g.myTurn ? 'shadow-[inset_4px_0_0_0_#6366f1]' : '',
                selectedGroupId === g.id
                  ? 'bg-indigo-100 dark:bg-indigo-900/40'
                  : (g.myTurn ? 'bg-indigo-50 dark:bg-indigo-500/20' : ''),
              ]"
              @click="selectedGroupId = g.id"
            >
              <div class="flex items-center gap-2">
                <span class="flex-1 min-w-0 truncate text-xs font-semibold text-gray-800 dark:text-gray-100">{{ groupTitleText(g) }}</span>
                <span v-if="g.destinationCountry" class="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" title="직송 목적지">{{ destinationLabelOf(g.destinationCountry) }}</span>
                <span class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium" :class="statusBadgeClass(g.status)">{{ g.status }}</span>
                <span v-if="g.myTurn" class="shrink-0 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-indigo-500" title="처리할 차례">⚡ 내 차례</span>
              </div>
              <div class="text-[10px] text-gray-400 mt-0.5 truncate">{{ groupSubtitle(g) }} · 견적건 {{ g.memberCount }} · 선적 {{ g.doneCount }}/{{ g.shipmentCount }}</div>
            </button>
          </div>
        </div>
      </div>

      <!-- 우: 그룹 보드 -->
      <div class="flex-1 min-w-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 p-5">
        <div v-if="selectedGroupId === null" class="py-20 text-center text-sm text-gray-400">
          ← 왼쪽에서 선적 그룹을 선택하세요.<span v-if="hasPool"><br />또는 미배치 발주서를 모아 새 그룹을 만드세요.</span>
        </div>
        <PcbShipmentGroupBoard
          v-else
          :key="selectedGroupId"
          :group-id="selectedGroupId"
          :readonly="relay"
          @changed="onBoardChanged"
          @deleted="onGroupDeleted"
        />
      </div>
    </div>

    <ToastMessage />
  </div>
</template>
