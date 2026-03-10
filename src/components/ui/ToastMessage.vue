<script setup lang="ts">
import { useToast } from '../../composables/useToast'

const { toast } = useToast()
</script>

<template>
  <Transition name="toast">
    <div
      v-if="toast"
      class="fixed top-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2"
      :class="toast.type === 'success'
        ? 'bg-emerald-500 text-white'
        : 'bg-red-500 text-white'"
    >
      <svg v-if="toast.type === 'success'" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      {{ toast.message }}
    </div>
  </Transition>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.3s;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
}
</style>
