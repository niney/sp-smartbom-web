<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { PcbItem } from '../types/bom'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const itId = route.params.itId as string
const loading = ref(false)
const pcbItemList = ref<PcbItem[]>([])

function getDesignator(item: PcbItem) {
  return item.referencePrefix || item.number?.[0] || '-'
}

async function fetchItem() {
  loading.value = true
  try {
    const res = await fetch(`${searchServerUrl}/api/spItems/${itId}`)
    const json = await res.json()
    const itExplan = json.data?.itExplan
    if (typeof itExplan === 'string') {
      pcbItemList.value = JSON.parse(itExplan)
    } else if (Array.isArray(itExplan)) {
      pcbItemList.value = itExplan
    }
  } catch (e) {
    console.error('Failed to fetch item:', e)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchItem()
})
</script>

<template>
  <div class="p-6">
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">BOM 검토</h1>
      <span class="text-sm text-gray-500 dark:text-gray-400">{{ itId }}</span>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>

    <div v-else-if="pcbItemList.length > 0">
      <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
        <table class="w-full text-sm text-left">
          <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
            <tr>
              <th class="px-4 py-3 font-medium w-16">LINE</th>
              <th class="px-4 py-3 font-medium w-32">DESIGNATOR</th>
              <th class="px-4 py-3 font-medium w-16 text-right">QTY</th>
              <th class="px-4 py-3 font-medium">MPN / MANUFACTURER</th>
              <th class="px-4 py-3 font-medium w-28">MATCH</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr
              v-for="(item, index) in pcbItemList"
              :key="index"
              class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            >
              <td class="px-4 py-3 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>
              <td class="px-4 py-3 text-gray-900 font-medium dark:text-white">{{ getDesignator(item) }}</td>
              <td class="px-4 py-3 text-gray-700 text-right dark:text-gray-300">{{ item.isPcb ? (item.qty || 1) : '-' }}</td>
              <td class="px-4 py-3">
                <div v-if="item.parts">
                  <p class="text-gray-900 dark:text-white">{{ item.parts.partName }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">{{ item.parts.manufacturerName }}</p>
                </div>
                <div v-else-if="item.isPcb" class="text-gray-400">—</div>
                <div v-else></div>
              </td>
              <td class="px-4 py-3">
                <template v-if="item.isPcb">
                  <span
                    v-if="item.parts"
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                  >
                    Found
                  </span>
                  <span
                    v-else
                    class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                  >
                    Not Found
                  </span>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div v-else class="py-12 text-center text-gray-400">데이터가 없습니다.</div>
  </div>
</template>
