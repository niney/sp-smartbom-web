<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { uploadAsCaseFile } from '../../services/uploadService'
import { resolveFileName } from '../../types/pcbCart'
import { createAsCase, updateAsCase, AS_CASE_TYPES, AS_CHARGES, defaultChargeFor, type AsCaseCandidate, type AsCaseFileUpload, type AsCaseType, type AsChargeType } from '../../services/asCaseService'

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

// A/S 접수(초안 '작성') 등록/수정 모달. 생산 협력사 자동(1곳 잠금/여러 곳 선택) + 유형/설명/첨부.
// editId 가 있으면 수정 모드(updateAsCase), 없으면 신규(createAsCase, status='작성').
const props = defineProps<{
  open: boolean
  itId: string
  itName?: string | null
  file?: string | null
  candidates: AsCaseCandidate[]
  editId?: number | null
  initial?: { targetMbNo: number; caseType: AsCaseType; chargeType: AsChargeType; description: string | null; files: AsCaseFileUpload[] } | null
}>()
const emit = defineEmits<{ (e: 'saved'): void; (e: 'close'): void }>()

const isEdit = computed(() => props.editId != null)

const selectedTarget = ref<number | null>(null)
const caseType = ref<AsCaseType>('제품불량')
const chargeType = ref<AsChargeType>('무상')
const description = ref('')

// 유형 선택 시 유상/무상 기본값 자동 세팅(관리자실수=유상/제품불량=무상). 이후 관리자가 유상/무상을 바꿀 수 있다.
const selectCaseType = (t: AsCaseType) => {
  caseType.value = t
  chargeType.value = defaultChargeFor(t)
}
const files = ref<AsCaseFileUpload[]>([])
const submitting = ref(false)
const uploading = ref(false)
const error = ref<string | null>(null)

watch(() => props.open, (o) => {
  if (!o) return
  error.value = null
  if (props.initial) {
    selectedTarget.value = props.initial.targetMbNo
    caseType.value = props.initial.caseType
    chargeType.value = props.initial.chargeType
    description.value = props.initial.description ?? ''
    files.value = [...props.initial.files]
  } else {
    selectedTarget.value = props.candidates.length === 1 ? props.candidates[0].mbNo : null
    caseType.value = '제품불량'
    chargeType.value = defaultChargeFor('제품불량')
    description.value = ''
    files.value = []
  }
})

const labelOf = (c: AsCaseCandidate) => `${c.companyName || c.name || `#${c.mbNo}`}${c.parentMbNo === 0 ? ' · 직거래' : ' · MD 경유'}`

const onFilesPicked = async (e: Event) => {
  const input = e.target as HTMLInputElement
  if (!input.files?.length) return
  uploading.value = true
  error.value = null
  try {
    for (const file of Array.from(input.files)) {
      const resp = await uploadAsCaseFile(file)
      for (const info of resp.data || []) {
        files.value.push({
          uploadFileName: info.uploadFileName,
          originFileName: info.originFileName,
          pathToken: info.pathToken,
          size: info.size,
        })
      }
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '파일 업로드 실패'
  } finally {
    uploading.value = false
    input.value = ''
  }
}
const removeFile = (idx: number) => { files.value.splice(idx, 1) }

const canSubmit = computed(() => selectedTarget.value != null && !submitting.value && !uploading.value)
const submit = async () => {
  if (!canSubmit.value || selectedTarget.value == null) return
  submitting.value = true
  error.value = null
  try {
    if (isEdit.value && props.editId != null) {
      // 수정: 첨부는 항상 현재 목록으로 교체(삭제 반영). 빈 배열이면 모두 삭제.
      await updateAsCase(props.editId, {
        itId: props.itId,
        targetMbNo: selectedTarget.value,
        caseType: caseType.value,
        chargeType: chargeType.value,
        description: description.value.trim() || null,
        files: files.value,
      })
    } else {
      await createAsCase({
        itId: props.itId,
        targetMbNo: selectedTarget.value,
        caseType: caseType.value,
        chargeType: chargeType.value,
        description: description.value.trim() || null,
        files: files.value.length ? files.value : undefined,
      })
    }
    emit('saved')
  } catch (e) {
    error.value = e instanceof Error ? e.message : (isEdit.value ? 'A/S 수정 실패' : 'A/S 등록 실패')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" @click.self="emit('close')">
    <div class="w-full max-w-lg rounded-xl bg-white p-5 text-gray-900 shadow-xl dark:bg-gray-800 dark:text-gray-100">
      <div class="mb-4 flex items-start justify-between">
        <h2 class="text-lg font-bold text-gray-900 dark:text-white">{{ isEdit ? 'A/S 수정' : 'A/S 등록' }}</h2>
        <button type="button" class="text-gray-400 hover:text-gray-600" @click="emit('close')">✕</button>
      </div>

      <div class="mb-4 rounded-lg bg-gray-50 px-3 py-2.5 text-sm dark:bg-gray-700/40">
        <div class="font-medium text-gray-900 dark:text-white">Q{{ itId }}</div>
        <a v-if="file" :href="`${samplepcbUrl}${file}`" target="_blank" rel="noopener" class="text-xs text-indigo-600 hover:underline dark:text-indigo-400" style="word-break: break-all">{{ resolveFileName(file) }}</a>
        <div v-else-if="itName" class="text-xs text-gray-500 dark:text-gray-400">{{ itName }}</div>
      </div>

      <div v-if="error" class="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{{ error }}</div>

      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-xs font-semibold text-gray-500">재생산 협력사</label>
          <div v-if="candidates.length === 1" class="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 dark:border-gray-600 dark:text-gray-100">
            {{ labelOf(candidates[0]) }}
          </div>
          <div v-else class="space-y-1">
            <label v-for="cand in candidates" :key="cand.mbNo" class="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-600" :class="selectedTarget === cand.mbNo ? 'ring-2 ring-indigo-500' : ''">
              <input v-model="selectedTarget" type="radio" :value="cand.mbNo" class="text-indigo-600" />
              <span class="text-gray-800 dark:text-gray-100">{{ labelOf(cand) }}</span>
            </label>
          </div>
        </div>

        <div>
          <label class="mb-1 block text-xs font-semibold text-gray-500">유형</label>
          <div class="flex gap-2">
            <label v-for="t in AS_CASE_TYPES" :key="t" class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-600" :class="caseType === t ? 'ring-2 ring-indigo-500' : ''">
              <input type="radio" :value="t" :checked="caseType === t" class="text-indigo-600" @change="selectCaseType(t)" />
              {{ t }}
            </label>
          </div>
        </div>

        <div>
          <label class="mb-1 block text-xs font-semibold text-gray-500">비용 (유상/무상)</label>
          <div class="flex gap-2">
            <label v-for="ch in AS_CHARGES" :key="ch" class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-600" :class="chargeType === ch ? 'ring-2 ring-indigo-500' : ''">
              <input v-model="chargeType" type="radio" :value="ch" class="text-indigo-600" />
              {{ ch }}
            </label>
          </div>
          <p class="mt-1 text-xs text-gray-400">기본: 관리자실수=유상, 제품불량=무상 (변경 가능). 협력사가 승인/반려합니다.</p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-semibold text-gray-500">설명</label>
          <textarea v-model="description" rows="3" placeholder="불량 원인 / 잘못 전달한 내용 등" class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-white"></textarea>
        </div>

        <div>
          <label class="mb-1 block text-xs font-semibold text-gray-500">참고파일 / 사진</label>
          <input type="file" multiple class="block w-full text-sm text-gray-500 file:mr-3 file:rounded-md file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-200 dark:file:bg-gray-700 dark:file:text-gray-200 dark:hover:file:bg-gray-600 dark:text-gray-400" :disabled="uploading" @change="onFilesPicked" />
          <p v-if="uploading" class="mt-1 text-xs text-gray-400">업로드 중…</p>
          <ul v-if="files.length" class="mt-2 space-y-1">
            <li v-for="(f, i) in files" :key="i" class="flex items-center justify-between rounded-md bg-gray-50 px-2 py-1 text-xs dark:bg-gray-700/50">
              <span class="truncate text-gray-700 dark:text-gray-200">{{ f.originFileName }}</span>
              <button type="button" class="ml-2 text-gray-400 hover:text-red-600" @click="removeFile(i)">✕</button>
            </li>
          </ul>
        </div>
      </div>

      <div class="mt-5 flex items-center justify-between">
        <p class="text-xs text-gray-400">{{ isEdit ? '초안을 수정합니다.' : "저장하면 '작성'(초안)으로 보관됩니다. 협력사엔 [접수 요청] 후 노출됩니다." }}</p>
        <div class="flex gap-2">
          <button type="button" class="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" @click="emit('close')">취소</button>
          <button type="button" class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" :disabled="!canSubmit" @click="submit">
            {{ submitting ? '저장 중…' : (isEdit ? '저장' : '등록') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
