<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{
  isOpen: boolean
  itId: string
  email: string
  name: string
}>()

const emit = defineEmits<{
  close: []
}>()

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const localEmail = ref('')
const sending = ref(false)

watch(() => props.isOpen, (open) => {
  if (open) {
    localEmail.value = props.email
  }
})

const sendMail = async () => {
  if (!localEmail.value.trim()) {
    alert('이메일을 입력해주세요.')
    return
  }
  sending.value = true
  try {
    const body = new URLSearchParams({
      w: 'estimateMail',
      it_id: props.itId,
      email: localEmail.value.trim(),
      name: props.name,
    })
    const res = await fetch(`${samplepcbUrl}/adm/shop_admin/ajax.estimate.php`, {
      method: 'POST',
      credentials: 'include',
      body,
    })
    const json = await res.json()
    if (json.result) {
      alert('견적서를 이메일,알림톡 보냈습니다.')
      emit('close')
    } else {
      alert('메일 발송에 실패하였습니다.')
    }
  } catch (e) {
    console.error('메일 발송 실패:', e)
    alert('메일 발송에 실패하였습니다.')
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 400px;"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-base font-semibold">견적서 메일 발송</h3>
        <button
          @click="emit('close')"
          class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 cursor-pointer"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 본문 -->
      <div class="px-5 py-4 space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">고객명</label>
          <p class="text-sm text-gray-900 dark:text-white">{{ name || '-' }}</p>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">이메일</label>
          <input
            v-model="localEmail"
            type="text"
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:focus:border-indigo-400"
            placeholder="이메일을 입력하세요"
          />
        </div>
      </div>

      <!-- 하단 버튼 -->
      <div class="flex justify-end gap-2 px-5 py-4 border-t border-gray-200 dark:border-gray-700">
        <button
          @click="emit('close')"
          class="cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          닫기
        </button>
        <button
          @click="sendMail"
          :disabled="sending"
          class="cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-indigo-500 dark:hover:bg-indigo-600"
        >
          {{ sending ? '발송 중...' : '발송' }}
        </button>
      </div>
    </div>
  </div>
</template>
