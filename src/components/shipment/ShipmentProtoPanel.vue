<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue'
import moment from 'moment'
import { useCurrentUser } from '../../composables/useCurrentUser'
import { useToast } from '../../composables/useToast'
import {
  PROTO_STATUSES,
  FIELD_LABELS,
  fieldsForTransition,
  nextStatusOf,
  actorForStatus,
  statusIndex,
  canEditArrivalFiles,
  loadProtoData,
  saveProtoData,
  clearProtoData,
  createDefaultProtoData,
} from '../../views/ShipmentProto.types'
import type { ProtoData, ProtoFile, ProtoRole, ProtoFieldKey } from '../../views/ShipmentProto.types'

const props = defineProps<{
  partnerOrderDocId: number
  partnerOrderName?: string
}>()

const emit = defineEmits<{
  changed: []
}>()

const { role, user } = useCurrentUser()
const { showToast } = useToast()
// GENERAL 은 이 화면에 도달하지 않지만, 안전하게 비-ADMIN 은 협력사로 취급한다.
const myRole = computed<ProtoRole>(() => (role.value === 'ADMIN' ? 'ADMIN' : 'PARTNER'))
const roleLabel = (r: ProtoRole) => (r === 'ADMIN' ? '관리자' : '협력사')

const data = ref<ProtoData>(createDefaultProtoData())

// 전이 단계에서 입력 중인 값(임시) — 진행 확정 시 data 로 커밋한다.
const form = reactive({
  shipDate: '',
  shippedAt: '',
  caseIdRequired: false,
  caseId: '',
  trackingNo: '',
  invoiceFile: null as ProtoFile | null,
  airWaybillFile: null as ProtoFile | null,
})

const memoDraft = ref('')
const formError = ref('')

const now = () => new Date().toISOString()
const fmtDateTime = (iso: string | null) => (iso ? moment(iso).format('YYYY-MM-DD HH:mm') : '-')
const fmtDate = (d: string) => (d ? moment(d).format('YYYY-MM-DD') : '-')
const fmtBytes = (b: number) => {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

// 목업 다운로드 — 실제 파일 내용이 없으므로 안내용 텍스트를 원본 파일명으로 내려준다("돌아가는척").
const downloadMockFile = (file: ProtoFile | null) => {
  if (!file) return
  const lines = [
    '※ 선적 목업 파일입니다 (실제 첨부 내용은 저장되지 않습니다).',
    `파일명: ${file.name}`,
    `첨부자: ${roleLabel(file.by)}`,
    `첨부시각: ${fmtDateTime(file.at)}`,
  ].join('\n')
  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name || 'mockup.txt'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const copyText = async (t: string) => {
  if (!t) return
  try {
    await navigator.clipboard.writeText(t)
    showToast('복사되었습니다')
  } catch {
    showToast('복사 실패', 'error')
  }
}

// ────────────── 로드 / 초기화 ──────────────
const initForm = () => {
  form.shipDate = data.value.shipDate
  form.shippedAt = data.value.shippedAt
  form.caseIdRequired = data.value.caseIdRequired
  form.caseId = data.value.caseId
  form.trackingNo = data.value.trackingNo
  form.invoiceFile = data.value.invoiceFile
  form.airWaybillFile = data.value.airWaybillFile
  formError.value = ''
}

const reload = () => {
  data.value = loadProtoData(props.partnerOrderDocId)
  memoDraft.value = data.value.memo
  initForm()
}

onMounted(reload)
watch(() => props.partnerOrderDocId, reload)

// ────────────── 진행 상태 계산 ──────────────
const currentStatus = computed(() => data.value.status)
const nextStatus = computed(() => nextStatusOf(currentStatus.value, data.value))
const nextActor = computed(() => (nextStatus.value ? actorForStatus(nextStatus.value) : null))
const isMyTurn = computed(() => nextActor.value !== null && nextActor.value === myRole.value)
const isDone = computed(() => nextStatus.value === null)
const transitionFields = computed(() => fieldsForTransition(nextStatus.value, data.value))
const arrivalFilesEditable = computed(() => canEditArrivalFiles(currentStatus.value))

const stepState = (status: string): 'done' | 'current' | 'todo' => {
  const ci = statusIndex(currentStatus.value)
  const si = statusIndex(status)
  if (si < ci) return 'done'
  if (si === ci) return 'current'
  return 'todo'
}

// ────────────── 파일 첨부(목업) ──────────────
const onFormFile = (e: Event, key: 'invoiceFile' | 'airWaybillFile') => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  if (!f) return
  form[key] = { name: f.name, size: f.size, at: now(), by: myRole.value }
  input.value = ''
}

const touch = () => {
  data.value.updatedAt = now()
  data.value.updatedBy = myRole.value
}

const persist = () => {
  saveProtoData(props.partnerOrderDocId, data.value)
  emit('changed')
}

// 국내도착 이후 — 양쪽이 직접 교체
const onArrivalFile = (e: Event, key: 'invoiceFile' | 'airWaybillFile') => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  if (!f) return
  data.value[key] = { name: f.name, size: f.size, at: now(), by: myRole.value }
  input.value = ''
  data.value.history.unshift({
    at: now(),
    by: myRole.value,
    fromStatus: currentStatus.value,
    toStatus: currentStatus.value,
    note: `${FIELD_LABELS[key]} 파일 교체 (${f.name})`,
  })
  touch()
  persist()
}

const removeArrivalFile = (key: 'invoiceFile' | 'airWaybillFile') => {
  if (!data.value[key]) return
  data.value[key] = null
  data.value.history.unshift({
    at: now(),
    by: myRole.value,
    fromStatus: currentStatus.value,
    toStatus: currentStatus.value,
    note: `${FIELD_LABELS[key]} 파일 제거`,
  })
  touch()
  persist()
}

// ────────────── 단계 진행(전이 커밋) ──────────────
const advance = () => {
  if (!isMyTurn.value || !nextStatus.value) return
  formError.value = ''

  // 필수값 검증
  for (const f of transitionFields.value) {
    if (!f.required) continue
    const v = form[f.key as keyof typeof form]
    const empty = f.key.endsWith('File') ? v == null : !v
    if (empty) {
      formError.value = `${FIELD_LABELS[f.key]} 값을 입력/첨부해 주세요.`
      return
    }
  }

  // 이 전이에 해당하는 필드만 data 로 반영
  for (const f of transitionFields.value) {
    const key = f.key as ProtoFieldKey
    ;(data.value as any)[key] = (form as any)[key]
  }

  const from = currentStatus.value
  const to = nextStatus.value
  data.value.status = to
  data.value.history.unshift({
    at: now(),
    by: myRole.value,
    fromStatus: from,
    toStatus: to,
    note: `${roleLabel(myRole.value)}가 '${to}'(으)로 진행`,
  })
  touch()
  persist()
  initForm()
}

// ────────────── 한 단계 되돌리기 (진행 실수 복구) ──────────────
const prevStatus = computed(() => {
  const i = statusIndex(currentStatus.value)
  return i > 0 ? PROTO_STATUSES[i - 1] : null
})
// 현재 상태로 진입시킨 주체(= 방금 진행한 사람)만 되돌릴 수 있다.
const canRevert = computed(
  () => prevStatus.value !== null && actorForStatus(currentStatus.value) === myRole.value,
)
const revert = () => {
  if (!canRevert.value || !prevStatus.value) return
  const from = currentStatus.value
  const to = prevStatus.value
  data.value.status = to
  data.value.history.unshift({
    at: now(),
    by: myRole.value,
    fromStatus: from,
    toStatus: to,
    note: `${roleLabel(myRole.value)}가 '${from}' → '${to}'(으)로 되돌림`,
  })
  touch()
  persist()
  initForm()
}

// ────────────── 메모(양쪽 항상) ──────────────
const memoDirty = computed(() => memoDraft.value !== data.value.memo)
const saveMemo = () => {
  data.value.memo = memoDraft.value
  touch()
  persist()
}

// ────────────── 데모 리셋 ──────────────
const resetProto = () => {
  if (!confirm('이 발주서의 선적 진행 목업 데이터를 초기화합니다. (localStorage에서 삭제)')) return
  clearProtoData(props.partnerOrderDocId)
  reload()
  emit('changed')
}
</script>

<template>
  <!-- 패널 기준 텍스트색 (값/파일명 등 색 미지정 요소가 검정으로 떨어지지 않게) -->
  <div class="space-y-5 text-gray-900 dark:text-gray-100">
    <!-- 상단: 발주서명 + 역할 -->
    <div class="flex items-center justify-between gap-2">
      <p v-if="partnerOrderName" class="text-sm font-medium text-gray-900 dark:text-white truncate m-0">
        {{ partnerOrderName }}
      </p>
      <span v-else />
      <span
        class="text-[11px] font-medium px-2 py-1 rounded-full shrink-0"
        :class="myRole === 'ADMIN'
          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'"
      >
        현재 로그인: {{ roleLabel(myRole) }}<span v-if="user?.mbName"> ({{ user.mbName }})</span>
      </span>
    </div>

    <!-- 스텝퍼 -->
    <div class="flex items-start">
      <template v-for="(s, i) in PROTO_STATUSES" :key="s">
        <div class="flex flex-col items-center" style="min-width: 0">
          <div
            class="w-7 h-7 shrink-0 rounded-full border-2 grid place-items-center leading-none text-[11px] font-semibold transition-colors"
            :class="{
              'bg-indigo-600 border-indigo-600 text-white': stepState(s) === 'current',
              'bg-emerald-500 border-emerald-500 text-white': stepState(s) === 'done',
              'bg-white border-gray-300 text-gray-400 dark:bg-gray-800 dark:border-gray-600': stepState(s) === 'todo',
            }"
          >
            <svg v-if="stepState(s) === 'done'" class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="3">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span v-else class="block">{{ i + 1 }}</span>
          </div>
          <span
            class="mt-1 text-[10px] whitespace-nowrap"
            :class="stepState(s) === 'current' ? 'font-semibold text-indigo-600 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400'"
          >{{ s }}</span>
        </div>
        <!-- 연결선: 원 중심(반지름 14px - 선 두께 절반 1px = 13px)에 정렬 -->
        <div
          v-if="i < PROTO_STATUSES.length - 1"
          class="flex-1 h-0.5 mx-1 mt-[13px]"
          :class="statusIndex(currentStatus) > i ? 'bg-emerald-400' : 'bg-gray-200 dark:bg-gray-700'"
        />
      </template>
    </div>

    <!-- 현재 단계 액션 카드 -->
    <div class="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
      <div class="px-4 py-2.5 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700 flex items-center gap-2">
        <span class="text-xs text-gray-500 dark:text-gray-400">현재 상태</span>
        <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ currentStatus }}</span>
        <svg v-if="!isDone" class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
        </svg>
        <span v-if="!isDone" class="text-sm font-semibold text-indigo-600 dark:text-indigo-300">{{ nextStatus }}</span>
        <button
          v-if="canRevert"
          class="ml-auto text-[11px] text-gray-500 hover:text-amber-600 dark:text-gray-400 dark:hover:text-amber-400 cursor-pointer"
          @click="revert"
        >← 이전 단계로</button>
      </div>

      <div class="px-4 py-4">
        <!-- 완료 -->
        <div v-if="isDone" class="text-center py-4">
          <div class="text-2xl mb-1">🎉</div>
          <p class="text-sm font-medium text-emerald-600 dark:text-emerald-400 m-0">모든 단계가 완료되었습니다.</p>
        </div>

        <!-- 내 차례 — 전이 폼 -->
        <template v-else-if="isMyTurn">
          <p class="text-xs text-gray-600 dark:text-gray-400 mb-3">
            다음 단계 <b class="text-gray-900 dark:text-white">{{ nextStatus }}</b> 진행 — 아래 값을 채우고 진행하세요.
            <span v-if="transitionFields.length === 0">(추가 입력 없음, 상태만 변경)</span>
          </p>

          <div v-if="transitionFields.length" class="grid grid-cols-2 gap-3 mb-3">
            <div v-for="f in transitionFields" :key="f.key" :class="f.key.endsWith('File') ? 'col-span-2' : ''">
              <label class="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">
                {{ FIELD_LABELS[f.key] }}
                <span v-if="f.required" class="text-red-500">*</span>
                <span v-else class="text-gray-400">(선택)</span>
              </label>

              <!-- date -->
              <input
                v-if="f.key === 'shipDate' || f.key === 'shippedAt'"
                v-model="(form as any)[f.key]"
                type="date"
                class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />

              <!-- text -->
              <input
                v-else-if="f.key === 'trackingNo' || f.key === 'caseId'"
                v-model="(form as any)[f.key]"
                type="text"
                class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                :placeholder="FIELD_LABELS[f.key]"
              />

              <!-- checkbox: Case ID 필요 -->
              <label
                v-else-if="f.key === 'caseIdRequired'"
                class="flex items-center gap-2 h-[34px] px-1 cursor-pointer text-sm"
              >
                <input v-model="form.caseIdRequired" type="checkbox" class="cursor-pointer" />
                <span class="text-gray-700 dark:text-gray-300">Case ID 사용 (체크 시 관리자 '선적'에서 Case ID 필수 입력)</span>
              </label>

              <!-- file: invoice / airwaybill -->
              <div v-else-if="f.key === 'invoiceFile' || f.key === 'airWaybillFile'">
                <div class="flex items-center gap-2">
                  <label class="px-3 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer">
                    파일 선택
                    <input type="file" class="hidden" @change="onFormFile($event, f.key as 'invoiceFile' | 'airWaybillFile')" />
                  </label>
                  <span v-if="(form as any)[f.key]" class="text-xs text-gray-700 dark:text-gray-300 truncate">
                    📎 {{ (form as any)[f.key].name }}
                    <span class="text-gray-400">({{ fmtBytes((form as any)[f.key].size) }})</span>
                  </span>
                  <span v-else class="text-xs text-gray-400">선택된 파일 없음</span>
                </div>
              </div>
            </div>
          </div>

          <p v-if="formError" class="text-[11px] text-red-600 dark:text-red-400 mb-2">⚠ {{ formError }}</p>
          <p v-if="nextStatus === '선적 요청'" class="text-[11px] text-gray-400 mb-2">
            ℹ Case ID 사용을 체크하면 관리자 '선적' 단계에서 Case ID 입력이 필수가 됩니다.
          </p>

          <button
            class="w-full px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 cursor-pointer"
            @click="advance"
          >
            '{{ nextStatus }}'(으)로 진행 →
          </button>
        </template>

        <!-- 상대 차례 — 대기 -->
        <div v-else class="text-center py-3">
          <p class="text-sm text-gray-500 dark:text-gray-400 m-0">
            ⏳ <b>{{ roleLabel(nextActor!) }}</b>의 작업 대기 중입니다.
          </p>
          <p class="text-[11px] text-gray-400 mt-1 m-0">
            ({{ roleLabel(nextActor!) }} 계정으로 로그인하면 '{{ nextStatus }}' 단계를 진행할 수 있습니다.)
          </p>
        </div>
      </div>
    </div>

    <!-- 수집된 값 요약 -->
    <div>
      <div class="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">입력 값</div>
      <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-gray-500 dark:text-gray-400 text-xs">출고예정일 <span class="text-emerald-600 dark:text-emerald-400">협력사</span></span>
          <span>{{ fmtDate(data.shipDate) }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-gray-500 dark:text-gray-400 text-xs">선적일 <span class="text-indigo-600 dark:text-indigo-400">관리자</span></span>
          <span>{{ fmtDate(data.shippedAt) }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-gray-500 dark:text-gray-400 text-xs">Case ID 사용 <span class="text-emerald-600 dark:text-emerald-400">협력사</span></span>
          <span>{{ data.caseIdRequired ? '예' : '아니오' }}</span>
        </div>
        <div class="flex justify-between gap-2 items-center">
          <span class="text-gray-500 dark:text-gray-400 text-xs">Tracking No <span class="text-indigo-600 dark:text-indigo-400">관리자</span></span>
          <span class="flex items-center gap-1.5">
            <span>{{ data.trackingNo || '-' }}</span>
            <button
              v-if="data.trackingNo"
              class="text-[10px] text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer"
              @click="copyText(data.trackingNo)"
            >복사</button>
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-gray-500 dark:text-gray-400 text-xs">Case ID <span class="text-indigo-600 dark:text-indigo-400">관리자</span></span>
          <span>{{ data.caseId || '-' }}</span>
        </div>
        <div class="flex justify-between gap-2 col-span-2 border-t border-gray-100 dark:border-gray-700/60 pt-2 items-center">
          <span class="text-gray-500 dark:text-gray-400 text-xs">Air Waybill</span>
          <span v-if="data.airWaybillFile" class="text-xs text-right flex items-center gap-2 min-w-0">
            <span class="truncate">
              📎 {{ data.airWaybillFile.name }}
              <span class="text-gray-400">· {{ roleLabel(data.airWaybillFile.by) }} · {{ fmtDateTime(data.airWaybillFile.at) }}</span>
            </span>
            <button
              class="shrink-0 text-[10px] px-1.5 py-0.5 rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
              @click="downloadMockFile(data.airWaybillFile)"
            >다운로드</button>
          </span>
          <span v-else class="text-gray-400 text-xs">미첨부</span>
        </div>
        <div class="flex justify-between gap-2 col-span-2 items-center">
          <span class="text-gray-500 dark:text-gray-400 text-xs">Invoice</span>
          <span v-if="data.invoiceFile" class="text-xs text-right flex items-center gap-2 min-w-0">
            <span class="truncate">
              📎 {{ data.invoiceFile.name }}
              <span class="text-gray-400">· {{ roleLabel(data.invoiceFile.by) }} · {{ fmtDateTime(data.invoiceFile.at) }}</span>
            </span>
            <button
              class="shrink-0 text-[10px] px-1.5 py-0.5 rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
              @click="downloadMockFile(data.invoiceFile)"
            >다운로드</button>
          </span>
          <span v-else class="text-gray-400 text-xs">미첨부</span>
        </div>
      </div>
      <p class="text-[10px] text-gray-400 mt-1">
        ※ 다운로드는 목업입니다 — 실제 파일 대신 안내용 파일이 받아집니다.
      </p>
    </div>

    <!-- 국내도착 이후: 파일 교체 (양쪽 가능) -->
    <div v-if="arrivalFilesEditable" class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
      <div class="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">
        파일 교체 <span class="text-gray-400">(국내도착부터 관리자·협력사 모두 가능)</span>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div v-for="key in (['airWaybillFile', 'invoiceFile'] as const)" :key="key">
          <div class="text-[11px] text-gray-500 dark:text-gray-400 mb-1">{{ FIELD_LABELS[key] }}</div>
          <div class="flex items-center gap-2">
            <label class="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer shrink-0">
              {{ data[key] ? '교체' : '첨부' }}
              <input type="file" class="hidden" @change="onArrivalFile($event, key)" />
            </label>
            <span v-if="data[key]" class="text-[11px] text-gray-600 dark:text-gray-300 truncate">{{ data[key]!.name }}</span>
            <button
              v-if="data[key]"
              class="text-[11px] text-red-500 hover:text-red-700 shrink-0 cursor-pointer"
              @click="removeArrivalFile(key)"
            >제거</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 메모 (양쪽 항상) -->
    <div>
      <label class="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">메모 <span class="text-gray-400">(관리자·협력사 공용)</span></label>
      <textarea
        v-model="memoDraft"
        rows="2"
        class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        placeholder="메모 입력..."
      />
      <div class="flex justify-end mt-1">
        <button
          class="px-3 py-1 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer"
          :disabled="!memoDirty"
          @click="saveMemo"
        >메모 저장</button>
      </div>
    </div>

    <!-- 변경 이력 -->
    <div v-if="data.history.length">
      <div class="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">변경 이력</div>
      <ul class="space-y-1.5 max-h-44 overflow-auto pr-1">
        <li
          v-for="(h, idx) in data.history"
          :key="idx"
          class="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300"
        >
          <span
            class="shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-medium"
            :class="h.by === 'ADMIN'
              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'"
          >{{ roleLabel(h.by) }}</span>
          <span class="flex-1">{{ h.note }}</span>
          <span class="text-gray-400 shrink-0">{{ fmtDateTime(h.at) }}</span>
        </li>
      </ul>
    </div>

    <!-- 하단: 초기화 + 마지막 변경 -->
    <div class="flex items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-gray-700/60">
      <button
        class="px-3 py-1.5 text-xs rounded-lg text-gray-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
        @click="resetProto"
      >목업 초기화</button>
      <span v-if="data.updatedAt" class="text-[11px] text-gray-400">
        마지막 변경: {{ roleLabel(data.updatedBy!) }} · {{ fmtDateTime(data.updatedAt) }}
      </span>
    </div>
  </div>
</template>
