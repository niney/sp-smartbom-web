<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authFetch } from '../services/fetchService'
import type { EstimateDetail, EstimateDetailResponse } from './RfqHistory.types'
import RfqItemTable from '../components/rfq/RfqItemTable.vue'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const id = route.params.id as string
const mbNo = (route.query.mbNo as string) || ''

const detail = ref<EstimateDetail | null>(null)
const loading = ref(false)

const fetchDetail = async () => {
  loading.value = true
  try {
    const params = mbNo ? `?mbNo=${mbNo}` : ''
    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/estimateDocuments/${id}${params}`)
    const json: EstimateDetailResponse = await res.json()
    if (json.result) {
      detail.value = json.data
    }
  } catch (e) {
    console.error('Failed to fetch estimate detail:', e)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchDetail()
})
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">RFQ 상세</h1>
      <template v-if="detail">
        <span class="text-gray-300 dark:text-gray-600">|</span>
        <span class="text-sm text-gray-500 dark:text-gray-400">{{ detail.itName || detail.itId }}</span>
      </template>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>
    <div v-else-if="!detail" class="py-12 text-center text-gray-400">데이터가 없습니다.</div>

    <template v-else>
      <!-- 아이템 목록 -->
      <RfqItemTable
        v-if="detail.items?.length"
        :items="detail.items"
      />
      <div v-else class="py-12 text-center text-gray-400">항목이 없습니다.</div>
    </template>
  </div>
</template>
