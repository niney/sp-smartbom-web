<script setup lang="ts">
import { useCurrentUser } from '../composables/useCurrentUser'

const { logout } = useCurrentUser()
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-gray-100 dark:bg-gray-900">
    <div class="text-center">
      <font-awesome-icon icon="lock" class="mb-4 text-5xl text-gray-400 dark:text-gray-500" />
      <h1 class="mb-2 text-2xl font-bold text-gray-800 dark:text-gray-100">
        접근 권한이 없습니다
      </h1>
      <p class="mb-6 text-gray-500 dark:text-gray-400">
        이 서비스를 사용하려면 파트너 또는 관리자 권한이 필요합니다.
      </p>
      <button
        class="rounded-md bg-blue-600 px-6 py-2 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
        @click="logout"
      >
        <font-awesome-icon icon="arrow-right-from-bracket" class="mr-2" />
        로그아웃
      </button>
    </div>
  </div>
</template>
