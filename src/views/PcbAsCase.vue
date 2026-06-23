<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useCurrentUser } from '../composables/useCurrentUser'
import { statusStyle } from '../utils/statusStyle'
import { getBomFileDownloadUrl } from '../services/uploadService'
import { resolveFileName } from '../types/pcbCart'
import PcbAsCreateModal from '../components/pcb/PcbAsCreateModal.vue'

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL
import {
  listAsCases,
  getAsCase,
  submitAsCase,
  deleteAsCase,
  acceptAsCase,
  rejectAsCase,
  proceedAsCase,
  searchOrdersByCustomer,
  getReorderCandidates,
  listCompletedOrders,
  AS_STATUS,
  defaultChargeFor,
  type AsCase,
  type AsOrderRow,
  type AsCaseCandidate,
  type AsCaseFileUpload,
  type AsCaseType,
  type AsChargeType,
} from '../services/asCaseService'

const { role } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')
const isPartner = computed(() => role.value === 'PARTNER')
const isMaster = computed(() => role.value === 'MASTER_DEALER')

const cases = ref<AsCase[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)

const flash = (msg: string) => {
  notice.value = msg
  window.setTimeout(() => { if (notice.value === msg) notice.value = null }, 3000)
}

const loadCases = async () => {
  loading.value = true
  error.value = null
  try {
    cases.value = await listAsCases()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '목록을 불러오지 못했습니다.'
  } finally {
    loading.value = false
  }
}

// 완료 여부 표시용 (관리자 검색)
const completedSet = ref<Set<string>>(new Set())
const loadCompleted = async () => {
  try {
    const c = await listCompletedOrders()
    completedSet.value = new Set(c.map((x) => x.itId))
  } catch {
    completedSet.value = new Set()
  }
}

onMounted(() => {
  loadCases()
  if (isAdmin.value) loadCompleted()
})

const trackLabel = (c: AsCase) => (c.parentMbNo === 0 ? '직거래' : `MD 경유${c.parentCompanyName ? ` · ${c.parentCompanyName}` : ''}`)
const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : '')
const chargeStyle = (ch?: string | null) =>
  ch === '무상'
    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
    : 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'

// ── 주문자 검색 → A/S 등록 (관리자) ──
const q = ref('')
const searchResults = ref<AsOrderRow[]>([])
const searching = ref(false)
const searched = ref(false)
const search = async () => {
  if (!q.value.trim()) return
  searching.value = true
  error.value = null
  try {
    const rows = await searchOrdersByCustomer(q.value.trim())
    searchResults.value = rows.map((r) => ({ ...r, completed: completedSet.value.has(r.itId) }))
    searched.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : '주문 검색 실패'
  } finally {
    searching.value = false
  }
}

// 등록/수정 모달 — 항상 마운트(open=false면 내부 숨김)해 open 워치 prefill 이 확실히 동작하게 한다.
const createOpen = ref(false)
const modalItId = ref('')
const modalItName = ref<string | null>(null)
const modalFile = ref<string | null>(null)
const createCandidates = ref<AsCaseCandidate[]>([])
const editId = ref<number | null>(null)
const editInitial = ref<{ targetMbNo: number; caseType: AsCaseType; chargeType: AsChargeType; description: string | null; files: AsCaseFileUpload[] } | null>(null)
const loadingCand = ref<string | null>(null) // 검색행/케이스 로딩 표시(itId 또는 'edit:'+id)

const openRegister = async (order: AsOrderRow) => {
  loadingCand.value = order.itId
  error.value = null
  try {
    const cands = await getReorderCandidates(order.itId)
    if (cands.length === 0) {
      error.value = '이 견적건의 생산 협력사를 찾을 수 없습니다(발주 전이거나 데이터 없음).'
      return
    }
    modalItId.value = order.itId
    modalItName.value = order.itName
    modalFile.value = order.file
    createCandidates.value = cands
    editId.value = null
    editInitial.value = null
    createOpen.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : '협력사 조회 실패'
  } finally {
    loadingCand.value = null
  }
}

const openEdit = async (c: AsCase) => {
  loadingCand.value = 'edit:' + c.id
  error.value = null
  try {
    const [cands, full] = await Promise.all([getReorderCandidates(c.itId), getAsCase(c.id)])
    modalItId.value = c.itId
    modalItName.value = c.itName
    modalFile.value = c.file
    createCandidates.value = cands
    editId.value = c.id
    editInitial.value = {
      targetMbNo: c.targetMbNo,
      caseType: c.caseType as AsCaseType,
      chargeType: c.chargeType === '유상' || c.chargeType === '무상' ? c.chargeType : defaultChargeFor(c.caseType as AsCaseType),
      description: c.description,
      files: (full.files ?? []).map((f) => ({
        uploadFileName: f.uploadFileName,
        originFileName: f.originFileName,
        pathToken: f.pathToken,
        size: f.size,
        fileType: f.fileType,
      })),
    }
    createOpen.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : '수정 정보를 불러오지 못했습니다.'
  } finally {
    loadingCand.value = null
  }
}

const onSaved = () => {
  createOpen.value = false
  flash(editId.value != null ? 'A/S 초안을 수정했습니다.' : 'A/S 초안이 저장되었습니다. 협력사에 보내려면 [접수 요청]을 누르세요.')
  editId.value = null
  editInitial.value = null
  loadCases()
}

// ── 상세 모달 ──
const detail = ref<AsCase | null>(null)
const detailLoading = ref(false)
const openDetail = async (c: AsCase) => {
  detail.value = c
  detailLoading.value = true
  try {
    detail.value = await getAsCase(c.id)
  } catch {
    // 첨부 없이 목록 데이터로 표시
  } finally {
    detailLoading.value = false
  }
}
const closeDetail = () => { detail.value = null }

// ── 접수 요청(전송) / 초안 삭제 (관리자) ──
const busyId = ref<number | null>(null)
const requestSubmit = async (c: AsCase) => {
  busyId.value = c.id
  try {
    await submitAsCase(c.id)
    flash('협력사에 접수 요청을 보냈습니다.')
    await loadCases()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '접수 요청 실패'
  } finally {
    busyId.value = null
  }
}
const removeDraft = async (c: AsCase) => {
  busyId.value = c.id
  try {
    await deleteAsCase(c.id)
    flash('초안을 삭제했습니다.')
    await loadCases()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '삭제 실패'
  } finally {
    busyId.value = null
  }
}

// ── 협력사 회신 ──
const replyOpen = ref(false)
const replyTarget = ref<AsCase | null>(null)
const replyAccept = ref(true)
const replyReason = ref('')
const replyBusy = ref(false)
const openReply = (c: AsCase, accept: boolean) => {
  replyTarget.value = c
  replyAccept.value = accept
  replyReason.value = ''
  replyOpen.value = true
}
const submitReply = async () => {
  if (!replyTarget.value) return
  replyBusy.value = true
  try {
    if (replyAccept.value) await acceptAsCase(replyTarget.value.id, replyReason.value.trim() || undefined)
    else await rejectAsCase(replyTarget.value.id, replyReason.value.trim() || undefined)
    replyOpen.value = false
    flash(replyAccept.value ? '재생산 가능으로 회신했습니다.' : '재생산 불가로 회신했습니다.')
    await loadCases()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '회신 실패'
  } finally {
    replyBusy.value = false
  }
}

// ── 재발주 진행 (관리자) ──
const proceedTarget = ref<AsCase | null>(null)
const proceedBusy = ref(false)
const submitProceed = async () => {
  if (!proceedTarget.value) return
  proceedBusy.value = true
  try {
    await proceedAsCase(proceedTarget.value.id)
    proceedTarget.value = null
    flash('재발주가 진행되었습니다. PCB 발주 내역에서 생산을 진행하세요.')
    await loadCases()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '재발주 진행 실패'
  } finally {
    proceedBusy.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-6">
    <div class="mb-5">
      <h1 class="text-xl font-bold text-gray-900 dark:text-white">PCB A/S</h1>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
        <template v-if="isAdmin">주문자(고객)로 검색해 A/S를 등록(초안)하고, [접수 요청]으로 협력사에 보냅니다. 재생산 가능 회신 건은 [재발주 진행].</template>
        <template v-else-if="isMaster">관리자↔협력사 사이 중계(읽기 전용)입니다.</template>
        <template v-else>받은 접수에 [재생산 가능]/[재생산 불가]로 회신하세요.</template>
      </p>
    </div>

    <div v-if="notice" class="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">{{ notice }}</div>
    <div v-if="error" class="mb-3 flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">
      <span>{{ error }}</span>
      <button type="button" class="text-red-500 hover:text-red-700" @click="error = null">✕</button>
    </div>

    <!-- 주문자 검색 → A/S 등록 (관리자) -->
    <div v-if="isAdmin" class="mb-6 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <h2 class="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-200">주문자로 A/S 접수</h2>
      <div class="flex gap-2">
        <input
          v-model="q"
          type="text"
          placeholder="주문자(고객) 이름으로 검색"
          class="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
          @keyup.enter="search"
        />
        <button type="button" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" :disabled="searching || !q.trim()" @click="search">
          {{ searching ? '검색 중…' : '검색' }}
        </button>
      </div>

      <div v-if="searched" class="mt-3 overflow-hidden rounded-lg border border-gray-100 dark:border-gray-700">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-left text-xs font-semibold text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
            <tr>
              <th class="px-3 py-2">견적건 / 주문자</th>
              <th class="px-3 py-2">완료</th>
              <th class="px-3 py-2 text-right"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr v-if="searchResults.length === 0"><td colspan="3" class="px-3 py-6 text-center text-gray-400">발주된 주문이 없습니다.</td></tr>
            <tr v-for="o in searchResults" :key="o.itId" class="hover:bg-gray-50 dark:hover:bg-gray-700/40">
              <td class="px-3 py-2">
                <div class="font-medium text-gray-900 dark:text-white">Q{{ o.itId }}</div>
                <a v-if="o.file" :href="`${samplepcbUrl}${o.file}`" target="_blank" rel="noopener" @click.stop class="text-xs text-indigo-600 hover:underline dark:text-indigo-400" style="word-break: break-all">{{ resolveFileName(o.file) }}</a>
                <div v-else-if="o.itName" class="text-xs text-gray-500 dark:text-gray-400">{{ o.itName }}</div>
                <div class="mt-0.5 text-xs text-gray-400">{{ o.memberName || '-' }}<span v-if="o.ctTime"> · {{ fmtDate(o.ctTime) }}</span></div>
              </td>
              <td class="px-3 py-2">
                <span v-if="o.completed" class="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">완료</span>
                <span v-else class="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">미완료</span>
              </td>
              <td class="px-3 py-2 text-right">
                <button type="button" class="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" :disabled="loadingCand === o.itId" @click="openRegister(o)">
                  {{ loadingCand === o.itId ? '…' : 'A/S 등록' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- A/S 현황 -->
    <div class="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-semibold text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
          <tr>
            <th class="px-4 py-3">견적건 / 주문자</th>
            <th class="px-4 py-3">유형 · 비용</th>
            <th class="px-4 py-3">협력사 / 트랙</th>
            <th class="px-4 py-3">상태 / 회차</th>
            <th class="px-4 py-3">접수일</th>
            <th class="px-4 py-3 text-right">액션</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading"><td colspan="6" class="px-4 py-10 text-center text-gray-400">불러오는 중…</td></tr>
          <tr v-else-if="cases.length === 0"><td colspan="6" class="px-4 py-10 text-center text-gray-400">A/S 건이 없습니다.</td></tr>
          <tr v-for="c in cases" :key="c.id" class="cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40" @click="openDetail(c)">
            <td class="px-4 py-3">
              <div class="font-medium text-gray-900 dark:text-white">Q{{ c.itId }}</div>
              <a v-if="c.file" :href="`${samplepcbUrl}${c.file}`" target="_blank" rel="noopener" @click.stop class="text-xs text-indigo-600 hover:underline dark:text-indigo-400" style="word-break: break-all">{{ resolveFileName(c.file) }}</a>
              <div v-else-if="c.itName" class="text-xs text-gray-500 dark:text-gray-400">{{ c.itName }}</div>
              <div class="mt-0.5 text-xs text-gray-400">{{ c.customerName || '-' }}<span v-if="c.orderDate"> · {{ fmtDate(c.orderDate ?? null) }}</span></div>
            </td>
            <td class="px-4 py-3">
              <div class="flex flex-wrap items-center gap-1">
                <span class="rounded-md px-1.5 py-0.5 text-xs font-medium" :class="c.caseType === '제품불량' ? 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'">{{ c.caseType }}</span>
                <span v-if="c.chargeType" class="rounded-md px-1.5 py-0.5 text-xs font-medium" :class="chargeStyle(c.chargeType)">{{ c.chargeType }}</span>
              </div>
            </td>
            <td class="px-4 py-3">
              <div class="text-gray-700 dark:text-gray-200">{{ c.targetCompanyName || c.targetName || `#${c.targetMbNo}` }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">{{ trackLabel(c) }}</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="statusStyle(c.status)">{{ c.status }}</span>
              <span v-if="c.reorderRound != null" class="ml-1.5 text-xs text-gray-500 dark:text-gray-400">{{ c.reorderRound }}차</span>
            </td>
            <td class="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{{ fmtDate(c.writeDate) }}</td>
            <td class="px-4 py-3 text-right" @click.stop>
              <template v-if="isAdmin && c.status === AS_STATUS.DRAFT">
                <button type="button" class="mr-1 rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700" :disabled="loadingCand === 'edit:' + c.id" @click="openEdit(c)">{{ loadingCand === 'edit:' + c.id ? '…' : '수정' }}</button>
                <button type="button" class="mr-1 rounded-md bg-indigo-600 px-2 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" :disabled="busyId === c.id" @click="requestSubmit(c)">접수 요청</button>
                <button type="button" class="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700" :disabled="busyId === c.id" @click="removeDraft(c)">삭제</button>
              </template>
              <template v-else-if="isPartner && c.status === AS_STATUS.RECEIVED">
                <button type="button" class="mr-1 rounded-md bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700" @click="openReply(c, true)">재생산 가능</button>
                <button type="button" class="rounded-md bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700" @click="openReply(c, false)">재생산 불가</button>
              </template>
              <template v-else-if="isAdmin && c.status === AS_STATUS.ACCEPTED">
                <button type="button" class="rounded-md bg-indigo-600 px-2 py-1 text-xs font-semibold text-white hover:bg-indigo-700" @click="proceedTarget = c">재발주 진행</button>
              </template>
              <span v-else class="text-xs text-gray-300 dark:text-gray-600">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 등록/수정 모달 (항상 마운트) -->
    <PcbAsCreateModal
      :open="createOpen"
      :it-id="modalItId"
      :it-name="modalItName"
      :file="modalFile"
      :candidates="createCandidates"
      :edit-id="editId"
      :initial="editInitial"
      @saved="onSaved"
      @close="createOpen = false"
    />

    <!-- 상세 모달 -->
    <div v-if="detail" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" @click.self="closeDetail">
      <div class="w-full max-w-lg rounded-xl bg-white p-5 text-gray-900 shadow-xl dark:bg-gray-800 dark:text-gray-100">
        <div class="mb-3 flex items-start justify-between">
          <h2 class="text-lg font-bold text-gray-900 dark:text-white">A/S 상세</h2>
          <button type="button" class="text-gray-400 hover:text-gray-600" @click="closeDetail">✕</button>
        </div>
        <dl class="grid grid-cols-[4.5rem_1fr] items-center gap-x-3 gap-y-2 text-sm">
          <dt class="text-gray-400">견적건</dt>
          <dd class="text-gray-800 dark:text-gray-100">{{ detail.itName || detail.itId }} <span class="text-xs text-gray-400">({{ detail.itId }})</span></dd>

          <dt class="text-gray-400">주문자</dt>
          <dd class="text-gray-800 dark:text-gray-100">{{ detail.customerName || '-' }}<span v-if="detail.orderDate" class="ml-2 text-xs text-gray-400">{{ fmtDate(detail.orderDate ?? null) }}</span></dd>

          <dt class="text-gray-400">협력사</dt>
          <dd class="text-gray-800 dark:text-gray-100">{{ detail.targetCompanyName || detail.targetName || `#${detail.targetMbNo}` }} · <span class="text-xs text-gray-500">{{ trackLabel(detail) }}</span></dd>

          <dt class="text-gray-400">유형</dt>
          <dd>
            <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="detail.caseType === '제품불량' ? 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'">{{ detail.caseType }}</span>
          </dd>

          <dt class="text-gray-400">비용</dt>
          <dd>
            <span v-if="detail.chargeType" class="rounded-full px-2 py-0.5 text-xs font-medium" :class="chargeStyle(detail.chargeType)">{{ detail.chargeType }}</span>
            <span v-else class="text-gray-400">-</span>
          </dd>

          <dt class="text-gray-400">상태</dt>
          <dd class="whitespace-nowrap">
            <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="statusStyle(detail.status)">{{ detail.status }}</span>
            <span v-if="detail.reorderRound != null" class="ml-1.5 text-xs text-gray-500">{{ detail.reorderRound }}차</span>
          </dd>

          <dt class="self-start text-gray-400">설명</dt>
          <dd class="self-start whitespace-pre-wrap text-gray-800 dark:text-gray-100">{{ detail.description || '—' }}</dd>

          <template v-if="detail.replyReason">
            <dt class="self-start text-gray-400">회신 사유</dt>
            <dd class="self-start whitespace-pre-wrap text-gray-800 dark:text-gray-100">{{ detail.replyReason }}</dd>
          </template>

          <dt class="self-start text-gray-400">첨부</dt>
          <dd class="self-start">
            <div v-if="detailLoading" class="text-xs text-gray-400">불러오는 중…</div>
            <div v-else-if="detail.files?.length" class="space-y-1">
              <a v-for="f in detail.files" :key="f.id" :href="getBomFileDownloadUrl(f.pathToken)" target="_blank" class="block truncate text-indigo-600 hover:underline dark:text-indigo-400">{{ f.originFileName }}</a>
            </div>
            <div v-else class="text-xs text-gray-400">없음</div>
          </dd>
        </dl>
        <div v-if="isAdmin && (detail.status === AS_STATUS.DRAFT || detail.status === AS_STATUS.ACCEPTED)" class="mt-4 flex justify-end gap-2">
          <template v-if="detail.status === AS_STATUS.DRAFT">
            <button type="button" class="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700" @click="openEdit(detail); closeDetail()">수정</button>
            <button type="button" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700" @click="requestSubmit(detail); closeDetail()">접수 요청</button>
          </template>
          <button v-else type="button" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700" @click="proceedTarget = detail; closeDetail()">재발주 진행</button>
        </div>
      </div>
    </div>

    <!-- 회신 모달 (협력사) -->
    <div v-if="replyOpen" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" @click.self="replyOpen = false">
      <div class="w-full max-w-md rounded-xl bg-white p-5 text-gray-900 shadow-xl dark:bg-gray-800 dark:text-gray-100">
        <h2 class="mb-1 text-lg font-bold text-gray-900 dark:text-white">{{ replyAccept ? '재생산 가능 회신' : '재생산 불가 회신' }}</h2>
        <p class="mb-3 text-sm text-gray-500">{{ replyTarget?.itName || replyTarget?.itId }}</p>
        <div v-if="replyTarget?.chargeType" class="mb-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:bg-gray-700/40 dark:text-gray-200">
          관리자 제시 비용
          <span class="ml-1 rounded-md px-1.5 py-0.5 text-xs font-medium" :class="chargeStyle(replyTarget?.chargeType)">{{ replyTarget?.chargeType }}</span>
          — 이 비용으로 {{ replyAccept ? '승인(재생산)' : '반려' }}하시겠습니까?
        </div>
        <label class="mb-1 block text-xs font-semibold text-gray-500">사유 {{ replyAccept ? '(선택)' : '(권장)' }}</label>
        <textarea v-model="replyReason" rows="3" class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-white"></textarea>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" @click="replyOpen = false">취소</button>
          <button type="button" class="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :class="replyAccept ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'" :disabled="replyBusy" @click="submitReply">
            {{ replyBusy ? '회신 중…' : (replyAccept ? '재생산 가능' : '재생산 불가') }}
          </button>
        </div>
      </div>
    </div>

    <!-- 재발주 진행 확인 (관리자) -->
    <div v-if="proceedTarget" class="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" @click.self="proceedTarget = null">
      <div class="w-full max-w-md rounded-xl bg-white p-5 text-gray-900 shadow-xl dark:bg-gray-800 dark:text-gray-100">
        <h2 class="mb-3 text-lg font-bold text-gray-900 dark:text-white">재발주 진행</h2>
        <div class="mb-3 rounded-lg bg-gray-50 px-3 py-2.5 text-sm dark:bg-gray-700/40">
          <div class="font-medium text-gray-900 dark:text-white">Q{{ proceedTarget.itId }}</div>
          <a v-if="proceedTarget.file" :href="`${samplepcbUrl}${proceedTarget.file}`" target="_blank" rel="noopener" class="text-xs text-indigo-600 hover:underline dark:text-indigo-400" style="word-break: break-all">{{ resolveFileName(proceedTarget.file) }}</a>
          <div v-else-if="proceedTarget.itName" class="text-xs text-gray-500 dark:text-gray-400">{{ proceedTarget.itName }}</div>
          <div class="mt-0.5 text-xs text-gray-400">{{ proceedTarget.customerName || '-' }}<span v-if="proceedTarget.orderDate"> · {{ fmtDate(proceedTarget.orderDate ?? null) }}</span></div>
        </div>
        <p class="mb-4 text-sm text-gray-600 dark:text-gray-300">
          위 견적건의 회차 발주서를 생성합니다(회차 자동 부여). 이후 <b>PCB 발주 내역</b>에서 발주접수부터 생산을 진행합니다.
        </p>
        <div class="flex justify-end gap-2">
          <button type="button" class="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" @click="proceedTarget = null">취소</button>
          <button type="button" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" :disabled="proceedBusy" @click="submitProceed">
            {{ proceedBusy ? '진행 중…' : '재발주 진행' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
