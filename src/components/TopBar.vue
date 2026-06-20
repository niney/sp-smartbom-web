<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useDarkMode } from '../composables/useDarkMode'
import { useCurrentUser } from '../composables/useCurrentUser'
import { useAppMode, type AppMode } from '../composables/useAppMode'

const router = useRouter()
const route = useRoute()
const isSettingsActive = computed(() => route.path.startsWith('/settings'))
const { isDark, toggleDark } = useDarkMode()
const { user, loadUser, logout, role } = useCurrentUser()
const { mode, setMode } = useAppMode()

// 역할별 모드 기본 경로 — 협력사는 관리자 전용 화면 대신 자기 화면으로
const MODE_DEFAULT_PATH: Record<AppMode, string> = {
  BOM: '/bom-review',
  PCB: '/pcb-review',
}
const MODE_DEFAULT_PATH_PARTNER: Record<AppMode, string> = {
  BOM: '/rfq-history',
  PCB: '/pcb-rfq-history',
}

function switchMode(next: AppMode) {
  if (mode.value === next) return
  setMode(next)
  const paths = role.value === 'ADMIN' ? MODE_DEFAULT_PATH : MODE_DEFAULT_PATH_PARTNER
  router.push(paths[next])
}

const isUserMenuOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)

function toggleUserMenu() {
  isUserMenuOpen.value = !isUserMenuOpen.value
}

function handleLogout() {
  isUserMenuOpen.value = false
  logout()
}

const onDocumentClick = (e: MouseEvent) => {
  if (userMenuRef.value && !userMenuRef.value.contains(e.target as Node)) {
    isUserMenuOpen.value = false
  }
}

onMounted(() => {
  loadUser()
  document.addEventListener('click', onDocumentClick)
})
onUnmounted(() => document.removeEventListener('click', onDocumentClick))
</script>

<template>
  <header class="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-gray-200 bg-white px-6 dark:border-gray-700 dark:bg-gray-800">
    <!-- 모드 토글 -->
    <div class="inline-flex rounded-lg border border-gray-200 overflow-hidden dark:border-gray-600">
      <button
        @click="switchMode('BOM')"
        class="cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors"
        :class="mode === 'BOM'
          ? 'bg-indigo-500 text-white'
          : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
      >BOM</button>
      <button
        @click="switchMode('PCB')"
        class="cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors border-l border-gray-200 dark:border-gray-600"
        :class="mode === 'PCB'
          ? 'bg-indigo-500 text-white'
          : 'bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700'"
      >PCB</button>
    </div>

    <!-- 사용자 정보 -->
    <div v-if="user" ref="userMenuRef" class="relative ml-auto">
      <button
        @click="toggleUserMenu"
        class="flex items-center gap-2 rounded-lg px-3 py-2 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
      >
        <font-awesome-icon icon="circle-user" class="h-5 w-5" />
        <span class="text-sm font-medium">{{ user.mbName || user.mbId || '' }}</span>
      </button>

      <!-- 드롭다운 메뉴 -->
      <div
        v-if="isUserMenuOpen"
        class="absolute right-0 top-full mt-1 w-52 rounded-md border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800"
      >
        <div class="border-b border-gray-200 px-4 py-3 dark:border-gray-700">
          <p class="text-sm font-medium text-gray-900 dark:text-gray-100">{{ user.mbName || '-' }}</p>
          <p v-if="user.mbEmail" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{{ user.mbEmail }}</p>
        </div>
        <button
          @click="handleLogout"
          class="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          <font-awesome-icon icon="arrow-right-from-bracket" class="h-3.5 w-3.5" />
          로그아웃
        </button>
      </div>
    </div>

    <!-- 설정 (ADMIN 전용, 모드와 무관한 전역 설정) -->
    <button
      v-if="role === 'ADMIN'"
      @click="router.push('/settings')"
      :class="isSettingsActive
        ? 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-white'
        : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'"
      class="rounded-lg p-2"
      title="설정"
    >
      <font-awesome-icon icon="gear" class="h-5 w-5" />
    </button>

    <!-- 다크모드 토글 -->
    <button
      @click="toggleDark"
      class="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
    >
      <svg v-if="isDark" class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
      </svg>
      <svg v-else class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
      </svg>
    </button>
  </header>
</template>
