<script setup lang="ts">
// 외부 공급사(Mouser/DigiKey 등) 발주 미리보기 → "카트/리스트 담기" 모달.
// service 가 공급사 응답을 공통 ExternalPreview 로 정규화하므로 이 모달은 공급사 무관하게 표시한다.
// 두 공급사 모두 자동 실주문이 아니라 공급사 사이트에서 사용자가 완료하는 "담기" 방식:
// - DigiKey: "DigiKey 리스트 열기" — third-party single-use URL 을 새 탭으로 열어 본인 myLists 에 담는다.
// - Mouser: "Mouser 카트에 담기" — 우리 SamplePCB 계정 카트에 담고, 그 계정으로 mouser.com 로그인 후 완료.
import { ref, computed, watch } from 'vue'
import { externalOrderPreview, externalOrderSubmit } from '../../services/purchaseOrderService'
import type { ExternalPreview } from '../../services/purchaseOrderService'

interface Props {
  isOpen: boolean
  podId: number | null
  partnerName?: string
  queueIndex?: number // 외부 공급사 순차 담기 진행(1부터)
  queueTotal?: number // 외부 공급사 전체 건수
}
const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  prev: []
  next: []
  submitted: [orderNo: string]
}>()

const loading = ref(false)
const submitting = ref(false)
const errorMsg = ref<string | null>(null)
const preview = ref<ExternalPreview | null>(null)
const done = ref(false) // 이 스텝에서 담기 완료 여부(완료 후에도 재담기 가능)

const isDigikey = computed(() => preview.value?.supplier === 'DigiKey')
const isMouser = computed(() => preview.value?.supplier === 'Mouser')
// 담기 버튼 라벨/헤더 (완료 후엔 "다시 …")
const actionVerb = computed(() => (isDigikey.value ? '리스트 열기' : isMouser.value ? '카트에 담기' : '담기'))
const supplierWord = computed(() => (isDigikey.value ? 'DigiKey ' : isMouser.value ? 'Mouser ' : ''))
const actionLabel = computed(() => (done.value ? '다시 ' : supplierWord.value) + actionVerb.value)
const headerSuffix = computed(() =>
  isDigikey.value ? '리스트 담기' : isMouser.value ? '카트 담기' : '주문 미리보기',
)
// 이전/다음 탐색(2건 이상일 때만 노출)
const multi = computed(() => (props.queueTotal ?? 0) > 1)
const canPrev = computed(() => (props.queueIndex ?? 1) > 1)
const canNext = computed(() => props.queueTotal != null && (props.queueIndex ?? 1) < props.queueTotal)

// 열림/스텝 이동(podId 변경) 시 미리보기 재로딩
watch(
  () => [props.isOpen, props.podId] as const,
  async ([open, podId]) => {
    done.value = false
    if (open && podId != null) {
      await loadPreview()
    } else {
      preview.value = null
      errorMsg.value = null
    }
  },
)

async function loadPreview() {
  if (props.podId == null) return
  loading.value = true
  errorMsg.value = null
  preview.value = null
  try {
    const res = await externalOrderPreview(props.podId)
    if (res.result && res.preview) {
      preview.value = res.preview
      const errs = res.preview.errors
      if (errs && errs.length) {
        errorMsg.value = errs.join(', ')
      }
    } else {
      errorMsg.value = res.message || '미리보기를 불러오지 못했습니다.'
    }
  } catch (e) {
    errorMsg.value = (e as Error)?.message || '미리보기 호출 실패'
  } finally {
    loading.value = false
  }
}

async function handleSubmit() {
  if (props.podId == null || submitting.value) return
  // 담기/열기는 실주문이 아니라 되돌릴 수 있는 동작이고 안내 배너가 이미 설명하므로 확인창 없이 바로 진행
  submitting.value = true
  errorMsg.value = null
  try {
    const res = await externalOrderSubmit(props.podId)
    if (res.result) {
      const openUrl = res.singleUseUrl || res.cartUrl
      if (openUrl) {
        window.open(openUrl, '_blank')
      }
      done.value = true // 모달 유지 → 재담기/이전·다음 이동 가능
      emit('submitted', res.singleUseUrl || res.cartKey || res.orderNo || '')
    } else {
      errorMsg.value = res.message || '처리에 실패했습니다.'
    }
  } catch (e) {
    errorMsg.value = (e as Error)?.message || '호출 실패'
  } finally {
    submitting.value = false
  }
}

function fmt(n: unknown): string {
  return typeof n === 'number' ? n.toLocaleString() : String(n ?? '-')
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
    @click.self="emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-gray-100"
      style="width: 760px; max-width: 92vw; max-height: 84vh"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-lg font-semibold">
          <span v-if="queueTotal && queueTotal > 1" class="text-sm text-gray-400 mr-1">({{ queueIndex }}/{{ queueTotal }})</span>
          {{ partnerName || preview?.supplier || '외부 공급사' }} {{ headerSuffix }}
          <span v-if="preview?.supplier" class="text-sm text-gray-500 ml-2">{{ preview.supplier }}</span>
        </h3>
        <button class="text-2xl leading-none text-gray-400 hover:text-gray-600" @click="emit('close')">×</button>
      </div>

      <!-- 본체 -->
      <div class="flex-1 overflow-auto px-5 py-4">
        <div v-if="loading" class="py-10 text-center text-gray-500">불러오는 중…</div>

        <template v-else-if="preview">
          <table class="w-full text-sm mb-3">
            <thead>
              <tr class="text-left text-gray-500 border-b border-gray-200 dark:border-gray-700">
                <th class="py-1">부품번호</th>
                <th>수량</th>
                <th>재고</th>
                <th class="text-right">단가</th>
                <th class="text-right">금액</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(l, i) in preview.lines"
                :key="i"
                class="border-b border-gray-100 dark:border-gray-800"
              >
                <td class="py-1">{{ l.partNumber }}</td>
                <td>{{ l.quantity }}</td>
                <td>{{ l.available ?? '-' }}</td>
                <td class="text-right">{{ fmt(l.unitPrice) }}</td>
                <td class="text-right">{{ fmt(l.extendedPrice) }}</td>
                <td class="pl-4">
                  <span v-if="l.backorder" class="text-amber-600 text-xs whitespace-nowrap">백오더(부분배송)</span>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="text-right text-base font-semibold mb-2">
            합계: {{ fmt(preview.total) }} {{ preview.currency }}
          </div>
          <div class="text-xs text-gray-500 space-y-0.5">
            <div v-if="preview.shipping?.primary">배송(재고분): {{ preview.shipping.primary }}</div>
            <div v-if="preview.shipping?.secondary">배송(백오더분): {{ preview.shipping.secondary }}</div>
            <div v-if="preview.payment">결제: {{ preview.payment }}</div>
            <div v-if="preview.note" class="text-amber-600">{{ preview.note }}</div>
          </div>

          <div v-if="isDigikey" class="mt-2 text-xs text-blue-600 dark:text-blue-400">
            ℹ "DigiKey 리스트 열기"를 누르면 디지키 사이트가 새 탭으로 열리고, 로그인하면 이 부품들이 myLists 에 담깁니다. 실제 주문/결제는 디지키 사이트에서 진행하세요.
          </div>
          <div v-else-if="isMouser" class="mt-2 text-xs text-blue-600 dark:text-blue-400">
            ℹ "Mouser 카트에 담기"를 누르면 SamplePCB Mouser 계정 카트에 부품이 담깁니다. mouser.com 에 로그인 → 저장된 카트에서 실제 주문/결제를 진행하세요.
          </div>

          <div v-if="done" class="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
            ✓ 처리되었습니다. 새 탭에서 완료하세요. 필요하면 다시 누르거나 이전/다음으로 이동할 수 있습니다.
          </div>

          <div v-if="errorMsg" class="mt-3 text-sm text-red-600">⚠ {{ errorMsg }}</div>
        </template>

        <div v-else-if="errorMsg" class="py-10 text-center text-red-600">{{ errorMsg }}</div>
      </div>

      <!-- 푸터 -->
      <div class="flex items-center gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <!-- 이전/다음 (2건 이상) -->
        <div v-if="multi" class="flex items-center gap-2 mr-auto">
          <button
            class="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 disabled:opacity-40"
            :disabled="!canPrev || submitting"
            @click="emit('prev')"
          >
            ← 이전
          </button>
          <button
            class="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 disabled:opacity-40"
            :disabled="!canNext || submitting"
            @click="emit('next')"
          >
            다음 →
          </button>
        </div>
        <button class="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600" @click="emit('close')">
          닫기
        </button>
        <button
          class="px-4 py-2 rounded-lg text-white bg-blue-600 disabled:opacity-50"
          :disabled="!preview || loading || submitting || !!errorMsg"
          @click="handleSubmit"
        >
          {{ submitting ? '처리 중…' : actionLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
