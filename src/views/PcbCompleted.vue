<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { listCompletedOrders, type CompletedOrder } from '../services/asCaseService'
import { resolveFileName } from '../types/pcbCart'

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

// 물류/선적이 완료된 견적건(생산 협력사 단위) 열람 전용 아카이브.
// A/S 접수는 'PCB A/S' 메뉴(주문자 검색)에서 한다. 백엔드가 역할 격리(관리자=전체, 협력사=본인, MD=본인 트랙).
const rows = ref<CompletedOrder[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

const load = async () => {
  loading.value = true
  error.value = null
  try {
    rows.value = await listCompletedOrders()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '완료 내역을 불러오지 못했습니다.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

const empty = computed(() => !loading.value && rows.value.length === 0)
const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : '')
const trackLabel = (r: CompletedOrder) => (r.parentMbNo === 0 ? '직거래' : `MD 경유${r.parentCompanyName ? ` · ${r.parentCompanyName}` : ''}`)
const partnerLabel = (r: CompletedOrder) => r.targetCompanyName || r.targetName || `#${r.targetMbNo}`
</script>

<template>
  <div class="mx-auto max-w-6xl px-4 py-6">
    <div class="mb-5">
      <h1 class="text-xl font-bold text-gray-900 dark:text-white">완료 내역</h1>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">물류/선적이 끝난 견적건입니다(열람 전용).</p>
    </div>

    <div v-if="error" class="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{{ error }}</div>

    <div class="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-semibold text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
          <tr>
            <th class="px-4 py-3">견적건 / 주문자</th>
            <th class="px-4 py-3">생산 협력사 / 트랙</th>
            <th class="px-4 py-3">회차</th>
            <th class="px-4 py-3">접수일</th>
            <th class="px-4 py-3">완료일</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading"><td colspan="5" class="px-4 py-10 text-center text-gray-400">불러오는 중…</td></tr>
          <tr v-else-if="empty"><td colspan="5" class="px-4 py-10 text-center text-gray-400">완료된 건이 없습니다.</td></tr>
          <tr v-for="r in rows" :key="r.docId" class="hover:bg-gray-50 dark:hover:bg-gray-700/40">
            <td class="px-4 py-3">
              <div class="font-medium text-gray-900 dark:text-white">Q{{ r.itId }}</div>
              <a v-if="r.file" :href="`${samplepcbUrl}${r.file}`" target="_blank" rel="noopener" class="text-xs text-indigo-600 hover:underline dark:text-indigo-400" style="word-break: break-all">{{ resolveFileName(r.file) }}</a>
              <div v-else-if="r.itName" class="text-xs text-gray-500 dark:text-gray-400">{{ r.itName }}</div>
              <div class="mt-0.5 text-xs text-gray-400">{{ r.customerName || '-' }}<span v-if="r.ctQty"> · {{ r.ctQty }}개</span></div>
            </td>
            <td class="px-4 py-3">
              <div class="text-gray-700 dark:text-gray-200">{{ partnerLabel(r) }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">{{ trackLabel(r) }}</div>
            </td>
            <td class="px-4 py-3">
              <span
                class="rounded-md px-1.5 py-0.5 text-xs font-semibold"
                :class="r.reorderRound > 0
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                  : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'"
              >{{ r.reorderRound === 0 ? '원주문' : `${r.reorderRound}차` }}</span>
            </td>
            <td class="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{{ fmtDate(r.orderDate ?? null) }}</td>
            <td class="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">{{ fmtDate(r.completedAt) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
