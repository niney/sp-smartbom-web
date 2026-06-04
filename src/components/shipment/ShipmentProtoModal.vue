<script setup lang="ts">
import ShipmentProtoPanel from './ShipmentProtoPanel.vue'

defineProps<{
  isOpen: boolean
  partnerOrderDocId: number
  partnerOrderName: string
}>()

const emit = defineEmits<{
  close: []
}>()

const handleClose = () => emit('close')
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0, 0, 0, 0.6)"
    @click.self="handleClose"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 760px; max-width: 94vw; max-height: 92vh"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700">
        <div class="min-w-0">
          <h3 class="text-base font-semibold m-0 flex items-center gap-2">
            선적 진행
            <span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              목업 · 브라우저 저장
            </span>
          </h3>
          <p class="text-xs mt-0.5 m-0 text-gray-500 dark:text-gray-400 truncate">
            {{ partnerOrderName }}
          </p>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-gray-700 shrink-0"
          @click="handleClose"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 본문: 재사용 패널 (모달이 열릴 때마다 v-if 로 재마운트 → 최신 localStorage 로드) -->
      <div class="flex-1 overflow-auto px-5 py-4">
        <ShipmentProtoPanel
          :partner-order-doc-id="partnerOrderDocId"
          :partner-order-name="''"
        />
      </div>

      <!-- 푸터 -->
      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t shrink-0 border-gray-200 dark:border-gray-700">
        <button
          class="px-4 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 cursor-pointer"
          @click="handleClose"
        >닫기</button>
      </div>
    </div>
  </div>
</template>
