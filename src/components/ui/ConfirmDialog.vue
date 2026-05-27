<script setup lang="ts">
withDefaults(defineProps<{
  isOpen: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'default'
  submitting?: boolean
}>(), {
  confirmLabel: '확인',
  cancelLabel: '취소',
  variant: 'default',
  submitting: false,
})

const emit = defineEmits<{
  close: []
  confirm: []
}>()
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="!submitting && emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 480px; max-width: 92vw;"
    >
      <div class="px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-base font-semibold m-0">{{ title }}</h3>
      </div>

      <div class="px-5 py-4 text-sm whitespace-pre-line text-gray-700 dark:text-gray-300">
        {{ message }}
      </div>

      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <button
          type="button"
          class="px-4 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="submitting"
          @click="emit('close')"
        >
          {{ cancelLabel }}
        </button>
        <button
          type="button"
          class="px-4 py-1.5 text-sm rounded-lg font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          :class="variant === 'danger'
            ? 'bg-red-600 hover:bg-red-700'
            : 'bg-indigo-600 hover:bg-indigo-700'"
          :disabled="submitting"
          @click="emit('confirm')"
        >
          {{ submitting ? '처리 중...' : confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
