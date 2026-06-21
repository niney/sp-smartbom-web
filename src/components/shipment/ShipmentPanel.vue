<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, defineAsyncComponent } from 'vue'
import moment from 'moment'
import { useCurrentUser } from '../../composables/useCurrentUser'
import { useToast } from '../../composables/useToast'
import {
  statusesOf,
  fieldLabel,
  fieldsForTransition,
  nextStatusOf,
  actorForStatus,
  statusIndex,
  canEditArrivalFiles,
  createDefaultProtoData,
  carriersFor,
} from '../../views/Shipment.types'
import type { ProtoData, ProtoFile, ProtoRole, ProtoFieldKey, ShipmentMode } from '../../views/Shipment.types'
import { saveShipmentProgress } from '../../services/shipmentService'
import { uploadShipmentFile, getShipmentFileDownloadUrl } from '../../services/uploadService'
import { DESTINATION_ADDRESSES } from '../../types/pcbPartnerOrderDoc'
// 인보이스 생성기는 jspdf/html2canvas 가 무거워 지연 로딩(필요할 때만 청크 로드).
const InvoiceEditorModal = defineAsyncComponent(() => import('./InvoiceEditorModal.vue'))

// 선적 1건의 진행 패널. 데이터는 부모(보드)가 prop 으로 내려주고, 저장은 shipmentId 기준.
const props = defineProps<{
  shipment: ProtoData
  // 마스터딜러: 발주서 트랙에 따라 강제 역할(자기 POD=PARTNER, 하위 POD=ADMIN). 미지정 시 로그인 역할 사용.
  forcedRole?: ProtoRole
  // 그룹 선적(PCB)에서 보내는측만 — invoiceFile 자리에 '인보이스 생성' 버튼(상업송장 생성기) 노출.
  enableInvoiceGen?: boolean
  // MD 중계 뷰 — 진행/되돌리기/파일교체/메모저장 숨김(열람만).
  readonly?: boolean
}>()

// 저장 성공 시 갱신된 단일 선적을 부모(보드)에 올려 in-place 패치하게 한다.
// (보드 전체 reload 을 피해 형제 카드의 미저장 입력이 사라지지 않도록)
const emit = defineEmits<{
  saved: [ProtoData]
}>()

const { role } = useCurrentUser()
const { showToast } = useToast()
// GENERAL 은 이 화면에 도달하지 않지만, 안전하게 비-ADMIN 은 협력사로 취급한다.
const myRole = computed<ProtoRole>(() => props.forcedRole ?? (role.value === 'ADMIN' ? 'ADMIN' : 'PARTNER'))
const roleLabel = (r: ProtoRole) => (r === 'ADMIN' ? '관리자' : '협력사')

const data = ref<ProtoData>(createDefaultProtoData())
const saving = ref(false)
const uploading = ref<ProtoFieldKey | null>(null)
const invoiceModalOpen = ref(false)
// 선적 모드 — 생성 시 박제(기본 international). 국내(domestic)면 택배 3단계.
const mode = computed<ShipmentMode>(() => data.value.mode ?? 'international')
const isDomestic = computed(() => mode.value === 'domestic')
// 택배사 datalist 제안 — 국내 모드 국가별(자유 입력 허용)
const carrierOptions = computed(() => carriersFor(data.value.domesticCountry || ''))
// 받는 곳 거점 주소 — 국내(택배) 모드에서 목적지 국가의 SamplePCB 거점 안내(협력사가 보낼 주소)
const destAddress = computed(() => {
  const c = data.value.domesticCountry
  return c ? (DESTINATION_ADDRESSES[c] ?? null) : null
})

// 인보이스 생성기에서 만든 파일 → 전이 폼 invoiceFile 로 첨부(이후 '진행'에서 커밋).
const onInvoiceGenerated = (pf: ProtoFile) => {
  form.invoiceFile = pf
}

// 전이 단계에서 입력 중인 값(임시) — 진행 확정 시 data 로 커밋한다.
const form = reactive({
  shipDate: '',
  shippedAt: '',
  caseIdRequired: false,
  caseId: '',
  trackingNo: '',
  carrier: '',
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

// 실제 파일 다운로드 — 파일서버 pathToken 기준 URL.
const downloadFile = (file: ProtoFile | null) => {
  if (!file?.pathToken) return
  const a = document.createElement('a')
  a.href = getShipmentFileDownloadUrl(file.pathToken)
  a.target = '_blank'
  a.rel = 'noopener'
  a.download = file.name || ''
  document.body.appendChild(a)
  a.click()
  a.remove()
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
  form.carrier = data.value.carrier
  form.invoiceFile = data.value.invoiceFile
  form.airWaybillFile = data.value.airWaybillFile
  formError.value = ''
}

const reload = () => {
  // 부모(보드)가 내려준 prop 을 로컬로 복사 — 저장 전까지 낙관적 편집
  data.value = JSON.parse(JSON.stringify(props.shipment))
  memoDraft.value = data.value.memo
  initForm()
}

onMounted(reload)
watch(() => props.shipment, reload)

// ────────────── 진행 상태 계산 ──────────────
const currentStatus = computed(() => data.value.status)
const nextStatus = computed(() => nextStatusOf(mode.value, currentStatus.value))
const nextActor = computed(() => (nextStatus.value ? actorForStatus(mode.value, nextStatus.value) : null))
const isMyTurn = computed(() => nextActor.value !== null && nextActor.value === myRole.value)
const isDone = computed(() => nextStatus.value === null)
const transitionFields = computed(() => fieldsForTransition(mode.value, nextStatus.value, data.value))
const arrivalFilesEditable = computed(() => canEditArrivalFiles(mode.value, currentStatus.value) && !props.readonly)

const stepState = (status: string): 'done' | 'current' | 'todo' => {
  const ci = statusIndex(mode.value, currentStatus.value)
  const si = statusIndex(mode.value, status)
  if (si < ci) return 'done'
  if (si === ci) return 'current'
  return 'todo'
}

// ────────────── 파일 업로드(파일서버) ──────────────
const uploadToProtoFile = async (f: File): Promise<ProtoFile> => {
  const resp = await uploadShipmentFile(f)
  const info = resp.data?.[0]
  if (!info) throw new Error('업로드 응답이 올바르지 않습니다')
  return {
    name: info.originFileName || f.name,
    size: info.size ?? f.size,
    at: now(),
    by: myRole.value,
    pathToken: info.pathToken,
    uploadFileName: info.uploadFileName,
  }
}

// 전이 폼 파일 선택 — 임시 form 에만 보관(진행 확정 시 커밋)
const onFormFile = async (e: Event, key: 'invoiceFile' | 'airWaybillFile') => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  uploading.value = key
  try {
    form[key] = await uploadToProtoFile(f)
  } catch (err) {
    showToast((err as Error).message || '업로드에 실패했습니다', 'error')
  } finally {
    uploading.value = null
  }
}

const touch = () => {
  data.value.updatedAt = now()
  data.value.updatedBy = myRole.value
}

// 서버 저장 — 성공 시 부모(보드)에 알려 재조회. 실패 시 prop 으로 롤백.
const persist = async (): Promise<boolean> => {
  if (data.value.id == null) {
    showToast('선적 정보가 없습니다', 'error')
    return false
  }
  saving.value = true
  try {
    data.value = await saveShipmentProgress(data.value.id, data.value)
    emit('saved', data.value)
    return true
  } catch (e) {
    showToast((e as Error).message || '저장에 실패했습니다', 'error')
    reload()
    return false
  } finally {
    saving.value = false
  }
}

// 국내도착 이후 — 양쪽이 직접 교체(업로드 후 즉시 반영+저장)
const onArrivalFile = async (e: Event, key: 'invoiceFile' | 'airWaybillFile') => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  uploading.value = key
  try {
    const pf = await uploadToProtoFile(f)
    data.value[key] = pf
    data.value.history.unshift({
      at: now(),
      by: myRole.value,
      fromStatus: currentStatus.value,
      toStatus: currentStatus.value,
      note: `${fieldLabel(mode.value, key)} 파일 교체 (${pf.name})`,
    })
    touch()
    await persist()
  } catch (err) {
    showToast((err as Error).message || '업로드에 실패했습니다', 'error')
  } finally {
    uploading.value = null
  }
}

const removeArrivalFile = async (key: 'invoiceFile' | 'airWaybillFile') => {
  if (!data.value[key]) return
  data.value[key] = null
  data.value.history.unshift({
    at: now(),
    by: myRole.value,
    fromStatus: currentStatus.value,
    toStatus: currentStatus.value,
    note: `${fieldLabel(mode.value, key)} 파일 제거`,
  })
  touch()
  await persist()
}

// ────────────── 단계 진행(전이 커밋) ──────────────
const advance = async () => {
  if (!isMyTurn.value || !nextStatus.value || saving.value) return
  formError.value = ''

  // 필수값 검증
  for (const f of transitionFields.value) {
    if (!f.required) continue
    const v = form[f.key as keyof typeof form]
    const empty = f.key.endsWith('File') ? v == null : !v
    if (empty) {
      formError.value = `${fieldLabel(mode.value, f.key)} 값을 입력/첨부해 주세요.`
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
  const ok = await persist()
  if (ok) initForm()
}

// ────────────── 한 단계 되돌리기 (진행 실수 복구) ──────────────
const prevStatus = computed(() => {
  const i = statusIndex(mode.value, currentStatus.value)
  const arr = statusesOf(mode.value)
  return i > 0 ? arr[i - 1] : null
})
// 현재 상태로 진입시킨 주체(= 방금 진행한 사람)만 되돌릴 수 있다.
const canRevert = computed(
  () => prevStatus.value !== null && actorForStatus(mode.value, currentStatus.value) === myRole.value,
)
const revert = async () => {
  if (!canRevert.value || !prevStatus.value || saving.value) return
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
  const ok = await persist()
  if (ok) initForm()
}

// ────────────── 메모(양쪽 항상) ──────────────
const memoDirty = computed(() => memoDraft.value !== data.value.memo)
const saveMemo = async () => {
  if (saving.value) return
  data.value.memo = memoDraft.value
  touch()
  await persist()
}
</script>

<template>
  <!-- 패널 기준 텍스트색 (값/파일명 등 색 미지정 요소가 검정으로 떨어지지 않게) -->
  <div class="space-y-5 text-gray-900 dark:text-gray-100">
    <!-- 스텝퍼 -->
    <div class="flex items-start">
      <template v-for="(s, i) in statusesOf(mode)" :key="s">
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
          v-if="i < statusesOf(mode).length - 1"
          class="flex-1 h-0.5 mx-1 mt-[13px]"
          :class="statusIndex(mode, currentStatus) > i ? 'bg-emerald-400' : 'bg-gray-200 dark:bg-gray-700'"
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
          v-if="canRevert && !readonly"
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

        <!-- MD 중계 열람 — 진행은 협력사·관리자가 한다 -->
        <div v-else-if="readonly" class="text-center py-3">
          <p class="text-sm text-gray-500 dark:text-gray-400 m-0">🔒 중계 열람 — 이 선적은 협력사·관리자가 진행합니다.</p>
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
                {{ fieldLabel(mode, f.key) }}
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

              <!-- carrier: 택배회사 (국내) — datalist 제안 + 자유 입력 -->
              <template v-else-if="f.key === 'carrier'">
                <input
                  v-model="form.carrier"
                  type="text"
                  :list="`carrier-${data.id ?? 'new'}`"
                  class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                  placeholder="택배회사 선택 또는 입력"
                />
                <datalist :id="`carrier-${data.id ?? 'new'}`">
                  <option v-for="c in carrierOptions" :key="c" :value="c" />
                </datalist>
              </template>

              <!-- text -->
              <input
                v-else-if="f.key === 'trackingNo' || f.key === 'caseId'"
                v-model="(form as any)[f.key]"
                type="text"
                class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                :placeholder="fieldLabel(mode, f.key)"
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
                <div class="flex items-center gap-2 flex-wrap">
                  <label class="px-3 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer">
                    {{ uploading === f.key ? '업로드 중...' : '파일 선택' }}
                    <input type="file" class="hidden" :disabled="uploading !== null" @change="onFormFile($event, f.key as 'invoiceFile' | 'airWaybillFile')" />
                  </label>
                  <button
                    v-if="f.key === 'invoiceFile' && enableInvoiceGen && !isDomestic && data.id != null"
                    type="button"
                    class="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 cursor-pointer"
                    @click="invoiceModalOpen = true"
                  >🧾 인보이스 생성</button>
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
            class="w-full px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            :disabled="saving || uploading !== null"
            @click="advance"
          >
            {{ saving ? '저장 중...' : `'${nextStatus}'(으)로 진행 →` }}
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

      <!-- 국내(domestic) 요약 — 택배 -->
      <div v-if="isDomestic" class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 p-3">
        <div v-if="destAddress" class="flex flex-col gap-0.5 col-span-2 border-b border-gray-100 dark:border-gray-700/60 pb-2">
          <span class="text-gray-500 dark:text-gray-400 text-xs">받는 곳</span>
          <span class="text-xs text-gray-700 dark:text-gray-200">{{ destAddress.company }}</span>
          <span class="text-[11px] text-gray-500 dark:text-gray-400">{{ destAddress.address }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-gray-500 dark:text-gray-400 text-xs">택배회사 <span class="text-emerald-600 dark:text-emerald-400">협력사</span></span>
          <span>{{ data.carrier || '-' }}</span>
        </div>
        <div class="flex justify-between gap-2 items-center">
          <span class="text-gray-500 dark:text-gray-400 text-xs">송장번호 <span class="text-emerald-600 dark:text-emerald-400">협력사</span></span>
          <span class="flex items-center gap-1.5">
            <span>{{ data.trackingNo || '-' }}</span>
            <button
              v-if="data.trackingNo"
              class="text-[10px] text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer"
              @click="copyText(data.trackingNo)"
            >복사</button>
          </span>
        </div>
        <div class="flex justify-between gap-2 col-span-2 border-t border-gray-100 dark:border-gray-700/60 pt-2 items-center">
          <span class="text-gray-500 dark:text-gray-400 text-xs">거래명세서</span>
          <span v-if="data.invoiceFile" class="text-xs text-right flex items-center gap-2 min-w-0">
            <span class="truncate">📎 {{ data.invoiceFile.name }}</span>
            <button class="shrink-0 text-[10px] px-1.5 py-0.5 rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer" @click="downloadFile(data.invoiceFile)">다운로드</button>
          </span>
          <span v-else class="text-gray-400 text-xs">미첨부</span>
        </div>
        <div class="flex justify-between gap-2 col-span-2 items-center">
          <span class="text-gray-500 dark:text-gray-400 text-xs">송장내역</span>
          <span v-if="data.airWaybillFile" class="text-xs text-right flex items-center gap-2 min-w-0">
            <span class="truncate">📎 {{ data.airWaybillFile.name }}</span>
            <button class="shrink-0 text-[10px] px-1.5 py-0.5 rounded border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer" @click="downloadFile(data.airWaybillFile)">다운로드</button>
          </span>
          <span v-else class="text-gray-400 text-xs">미첨부</span>
        </div>
      </div>

      <!-- 국제(international) 요약 -->
      <div v-else class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 p-3">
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
              @click="downloadFile(data.airWaybillFile)"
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
              @click="downloadFile(data.invoiceFile)"
            >다운로드</button>
          </span>
          <span v-else class="text-gray-400 text-xs">미첨부</span>
        </div>
      </div>
    </div>

    <!-- 국내도착 이후: 파일 교체 (양쪽 가능) -->
    <div v-if="arrivalFilesEditable" class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
      <div class="text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">
        파일 교체 <span class="text-gray-400">(국내도착부터 관리자·협력사 모두 가능)</span>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div v-for="key in (['airWaybillFile', 'invoiceFile'] as const)" :key="key">
          <div class="text-[11px] text-gray-500 dark:text-gray-400 mb-1">{{ fieldLabel(mode, key) }}</div>
          <div class="flex items-center gap-2">
            <label class="px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-700 cursor-pointer shrink-0">
              {{ uploading === key ? '업로드 중...' : (data[key] ? '교체' : '첨부') }}
              <input type="file" class="hidden" :disabled="uploading !== null" @change="onArrivalFile($event, key)" />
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
        :readonly="readonly"
        class="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        placeholder="메모 입력..."
      />
      <div v-if="!readonly" class="flex justify-end mt-1">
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

    <!-- 하단: 마지막 변경 (한 번이라도 진행한 경우만) -->
    <div v-if="data.updatedAt && data.updatedBy" class="flex items-center justify-end gap-2 pt-1 border-t border-gray-100 dark:border-gray-700/60">
      <span class="text-[11px] text-gray-400">
        마지막 변경: {{ roleLabel(data.updatedBy!) }} · {{ fmtDateTime(data.updatedAt) }}
      </span>
    </div>

    <!-- 상업송장 생성기 (그룹 선적 보내는측) — v-if 로 열 때만 마운트(지연 로딩) -->
    <InvoiceEditorModal
      v-if="invoiceModalOpen"
      :shipment-id="data.id"
      @close="invoiceModalOpen = false"
      @generated="onInvoiceGenerated"
    />
  </div>
</template>
