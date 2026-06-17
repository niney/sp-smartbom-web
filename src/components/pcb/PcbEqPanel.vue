<script setup lang="ts">
import { ref, computed } from 'vue'
import moment from 'moment'
import { authFetch } from '../../services/fetchService'
import { uploadBomFile, getBomFileDownloadUrl, type BomUploadFileInfo } from '../../services/uploadService'
import { useToast } from '../../composables/useToast'
import { statusStyle } from '../../utils/statusStyle'
import { EQ_STATUSES, eqActionFor, eqStatusIndex, EQ_ROLE_LABEL, eqRevertFor, type EqRole } from '../../types/pcbEqWorkflow'

interface EqFile {
  id: number
  uploadFileName: string
  originFileName: string
  pathToken: string
  size: number
  fileType: string | null
}
interface EqHistoryEntry {
  at: string
  byRole: string
  fromStatus: string
  toStatus: string
  note: string
}

const props = defineProps<{
  docId: number | string
  status: string
  myRole: EqRole | null
  eqFiles: EqFile[]
  eqHistory: EqHistoryEntry[]
  // RECEIVER 이지만 실제 생산자(하위)가 아닌 마스터딜러 fallback — '대신 진행'으로 약하게 표현
  fallback?: boolean
}>()
const emit = defineEmits<{ updated: [] }>()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { showToast } = useToast()

const submitting = ref(false)
const eqFile = ref<File | null>(null)
const workingFile = ref<File | null>(null)

const action = computed(() => eqActionFor(props.status))
const isMyTurn = computed(() => action.value != null && props.myRole != null && action.value.actor === props.myRole)
// 정방향 액션 버튼 스타일 — fallback(마스터딜러 대신 진행)이면 보조(아웃라인), 아니면 강조(인디고)
const primaryBtnClass = computed(() => props.fallback
  ? 'rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10'
  : 'rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700')
const isDone = computed(() => props.status === '생산완료')
const currentIndex = computed(() => eqStatusIndex(props.status))

const stepState = (s: string): 'done' | 'current' | 'todo' => {
  const si = eqStatusIndex(s)
  if (si < currentIndex.value) return 'done'
  if (si === currentIndex.value) return 'current'
  return 'todo'
}

const eqAttachments = computed(() => props.eqFiles.filter((f) => f.fileType === 'eq'))
const workingAttachments = computed(() => props.eqFiles.filter((f) => f.fileType === 'working'))
const hasPicked = computed(() => eqFile.value != null || workingFile.value != null)

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const onEqFile = (e: Event) => {
  eqFile.value = (e.target as HTMLInputElement).files?.[0] ?? null
}
const onWorkingFile = (e: Event) => {
  workingFile.value = (e.target as HTMLInputElement).files?.[0] ?? null
}

const post = async (endpoint: string, body?: unknown) => {
  const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/${props.docId}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  return (await res.json()) as { result: boolean; message?: string }
}

// 발주접수 → EQ승인요청: EQ/Working 파일 업로드 후 전이 (둘 다 선택, 미선택이면 기존 첨부 유지)
const submitEqRequest = async () => {
  if (submitting.value) return
  submitting.value = true
  try {
    const filesPayload: Array<BomUploadFileInfo & { fileType: string }> = []
    if (eqFile.value) {
      const r = await uploadBomFile(eqFile.value)
      if (!r.result || !r.data?.length) {
        showToast('EQ 파일 업로드에 실패했습니다.', 'error')
        return
      }
      filesPayload.push({ ...r.data[0], fileType: 'eq' })
    }
    if (workingFile.value) {
      const r = await uploadBomFile(workingFile.value)
      if (!r.result || !r.data?.length) {
        showToast('Working 파일 업로드에 실패했습니다.', 'error')
        return
      }
      filesPayload.push({ ...r.data[0], fileType: 'working' })
    }
    const body = filesPayload.length ? { files: filesPayload } : {}
    const json = await post('eq-request', body)
    if (!json.result) {
      showToast(json.message || 'EQ 승인요청에 실패했습니다.', 'error')
      return
    }
    showToast('EQ 승인요청을 보냈습니다.', 'success')
    eqFile.value = null
    workingFile.value = null
    emit('updated')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '처리에 실패했습니다.', 'error')
  } finally {
    submitting.value = false
  }
}

const doAction = async (endpoint: string, successMsg: string, body?: unknown) => {
  if (submitting.value) return
  submitting.value = true
  try {
    const json = await post(endpoint, body)
    if (!json.result) {
      showToast(json.message || '처리에 실패했습니다.', 'error')
      return
    }
    showToast(successMsg, 'success')
    emit('updated')
  } catch (e) {
    showToast(e instanceof Error ? e.message : '처리에 실패했습니다.', 'error')
  } finally {
    submitting.value = false
  }
}

const approve = () => doAction('eq-approve', 'EQ를 승인했습니다.')
const reject = () => {
  const reason = window.prompt('반려 사유를 입력하세요. (협력사에게 표시됩니다)')
  if (reason == null) return
  doAction('eq-reject', 'EQ를 반려했습니다.', { reason })
}
const productionStart = () => doAction('production-start', '생산을 시작했습니다.')
const productionComplete = () => doAction('production-complete', '생산을 완료했습니다.')

// 다음 행동 주체 안내 (대기 중일 때)
const waitingFor = computed(() => (action.value ? EQ_ROLE_LABEL[action.value.actor] : null))

// 한 칸 되돌리기 — 현재 상태를 만든 주체가 직전으로 (실수 정정)
const revertInfo = computed(() => eqRevertFor(props.status))
const canRevert = computed(() => revertInfo.value != null && props.myRole != null && revertInfo.value.actor === props.myRole)
const revert = () => {
  const r = revertInfo.value
  if (!r || submitting.value) return
  if (!window.confirm(`'${r.label}' — 상태를 '${props.status}'에서 '${r.to}'(으)로 되돌립니다. 계속하시겠습니까?`)) return
  doAction('revert', `${r.label} 완료`)
}
</script>

<template>
  <div class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
    <div class="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-700">
      <h2 class="text-sm font-bold text-gray-900 dark:text-white">EQ 승인 / 생산 진행</h2>
      <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(status)">{{ status }}</span>
    </div>

    <div class="p-4">
      <!-- 진행 스텝퍼 -->
      <ol class="mb-4 flex items-center">
        <li v-for="(s, i) in EQ_STATUSES" :key="s" class="flex flex-1 items-center last:flex-none">
          <div class="flex flex-col items-center">
            <span
              class="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold"
              :class="{
                'bg-emerald-500 text-white': stepState(s) === 'done',
                'bg-indigo-600 text-white ring-4 ring-indigo-200 dark:ring-indigo-500/30': stepState(s) === 'current',
                'bg-gray-200 text-gray-400 dark:bg-gray-700 dark:text-gray-500': stepState(s) === 'todo',
              }"
            >
              <svg v-if="stepState(s) === 'done'" class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="3">
                <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
              <template v-else>{{ i + 1 }}</template>
            </span>
            <span
              class="mt-1 whitespace-nowrap text-[11px]"
              :class="stepState(s) === 'current' ? 'font-semibold text-indigo-600 dark:text-indigo-400' : 'text-gray-500 dark:text-gray-400'"
            >{{ s }}</span>
          </div>
          <div v-if="i < EQ_STATUSES.length - 1" class="mx-1 mb-4 h-0.5 flex-1" :class="stepState(EQ_STATUSES[i + 1]) === 'todo' ? 'bg-gray-200 dark:bg-gray-700' : 'bg-emerald-500'"></div>
        </li>
      </ol>

      <!-- 액션 영역 -->
      <div v-if="isDone" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
        생산이 완료되었습니다. 물류/선적을 진행할 수 있습니다.
      </div>

      <!-- 내 차례 (fallback이면 '하위 차례 + 대신 진행'으로 약하게) -->
      <div
        v-else-if="isMyTurn"
        class="rounded-lg border p-3"
        :class="fallback
          ? 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800'
          : 'border-indigo-200 bg-indigo-50/50 dark:border-indigo-500/30 dark:bg-indigo-500/[0.06]'"
      >
        <p v-if="fallback" class="mb-2 text-xs text-gray-600 dark:text-gray-300">
          하위 협력사가 진행할 차례입니다. 필요하면 마스터딜러가 대신 진행할 수 있습니다.
        </p>
        <p v-else class="mb-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">⚡ 지금 당신 차례입니다</p>

        <!-- 발주접수 → EQ승인요청 (수주자: EQ/Working 첨부 + 요청) -->
        <template v-if="status === '발주접수'">
          <div class="grid gap-2 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">EQ 파일 (선택)</label>
              <label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-white/10" :class="submitting ? 'pointer-events-none opacity-40' : ''">
                파일 선택
                <input type="file" class="hidden" :disabled="submitting" @change="onEqFile" />
              </label>
              <span v-if="eqFile" class="ml-2 text-xs text-gray-600 dark:text-gray-300">{{ eqFile.name }}</span>
            </div>
            <div>
              <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">Working 파일 (선택)</label>
              <label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-white/10" :class="submitting ? 'pointer-events-none opacity-40' : ''">
                파일 선택
                <input type="file" class="hidden" :disabled="submitting" @change="onWorkingFile" />
              </label>
              <span v-if="workingFile" class="ml-2 text-xs text-gray-600 dark:text-gray-300">{{ workingFile.name }}</span>
            </div>
          </div>
          <div v-if="hasPicked" class="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
            선택한 파일은 아직 저장되지 않았습니다. ‘EQ 승인요청’을 눌러야 업로드됩니다.
          </div>
          <button
            @click="submitEqRequest"
            :disabled="submitting"
            class="mt-3 cursor-pointer disabled:opacity-50"
            :class="primaryBtnClass"
          >{{ fallback ? '마스터딜러가 대신 EQ 승인요청' : 'EQ 승인요청' }}</button>
        </template>

        <!-- EQ승인요청 → 승인/반려 (발주자) -->
        <template v-else-if="status === 'EQ승인요청'">
          <p class="mb-2 text-xs text-gray-600 dark:text-gray-300">수주 협력사의 EQ 승인요청을 검토하세요.</p>
          <div class="flex gap-2">
            <button @click="approve" :disabled="submitting" class="cursor-pointer rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">EQ 승인</button>
            <button @click="reject" :disabled="submitting" class="cursor-pointer rounded-lg border border-red-300 px-5 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10">반려</button>
          </div>
        </template>

        <!-- EQ완료 → 생산시작 (수주자) -->
        <template v-else-if="status === 'EQ완료'">
          <button @click="productionStart" :disabled="submitting" class="cursor-pointer disabled:opacity-50" :class="primaryBtnClass">{{ fallback ? '대신 생산 시작' : '생산 시작' }}</button>
        </template>

        <!-- 생산시작 → 생산완료 (수주자) -->
        <template v-else-if="status === '생산시작'">
          <button @click="productionComplete" :disabled="submitting" class="cursor-pointer disabled:opacity-50" :class="primaryBtnClass">{{ fallback ? '대신 생산 완료' : '생산 완료' }}</button>
        </template>
      </div>

      <!-- 상대 처리 대기 -->
      <div v-else class="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
        <template v-if="waitingFor">{{ waitingFor }}의 처리를 기다리고 있습니다.</template>
        <template v-else>진행 대기 중입니다.</template>
      </div>

      <!-- 되돌리기 (현재 상태를 만든 주체의 실수 정정) -->
      <div v-if="canRevert" class="mt-2 text-right">
        <button
          @click="revert"
          :disabled="submitting"
          class="cursor-pointer text-xs text-gray-400 underline hover:text-red-500 disabled:opacity-50 dark:hover:text-red-400"
        >↩ {{ revertInfo?.label }}</button>
      </div>

      <!-- EQ / Working 첨부 -->
      <div v-if="eqAttachments.length || workingAttachments.length" class="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <span class="text-xs font-medium text-gray-600 dark:text-gray-300">EQ 첨부</span>
          <ul v-if="eqAttachments.length" class="mt-1 space-y-1">
            <li v-for="f in eqAttachments" :key="f.id" class="flex items-center gap-2 text-xs">
              <a :href="getBomFileDownloadUrl(f.pathToken)" target="_blank" rel="noopener" class="text-indigo-600 hover:underline dark:text-indigo-400">{{ f.originFileName }}</a>
              <span class="text-gray-400">({{ formatSize(f.size) }})</span>
            </li>
          </ul>
          <p v-else class="mt-1 text-xs text-gray-400">없음</p>
        </div>
        <div>
          <span class="text-xs font-medium text-gray-600 dark:text-gray-300">Working 첨부</span>
          <ul v-if="workingAttachments.length" class="mt-1 space-y-1">
            <li v-for="f in workingAttachments" :key="f.id" class="flex items-center gap-2 text-xs">
              <a :href="getBomFileDownloadUrl(f.pathToken)" target="_blank" rel="noopener" class="text-indigo-600 hover:underline dark:text-indigo-400">{{ f.originFileName }}</a>
              <span class="text-gray-400">({{ formatSize(f.size) }})</span>
            </li>
          </ul>
          <p v-else class="mt-1 text-xs text-gray-400">없음</p>
        </div>
      </div>

      <!-- 진행 이력 -->
      <div v-if="eqHistory.length" class="mt-4">
        <span class="text-xs font-medium text-gray-600 dark:text-gray-300">진행 이력</span>
        <ul class="mt-1 space-y-1">
          <li v-for="(h, i) in [...eqHistory].reverse()" :key="i" class="flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500 dark:text-gray-400">
            <span class="text-gray-400">{{ moment(h.at).format('MM-DD HH:mm') }}</span>
            <span class="rounded bg-gray-100 px-1.5 py-0.5 text-gray-600 dark:bg-gray-700 dark:text-gray-300">{{ h.byRole }}</span>
            <span>{{ h.fromStatus }} → {{ h.toStatus }}</span>
            <span v-if="h.note && h.note !== h.toStatus" class="text-gray-400">· {{ h.note }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
