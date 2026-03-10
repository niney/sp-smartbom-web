<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { PcbItem } from '../types/bom'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const itId = route.params.itId as string
const loading = ref(false)
const pcbItemList = ref<PcbItem[]>([])
const expandedRows = ref<Set<number>>(new Set())

// 원본 패널
const showOriginPanel = ref(true)
const originWidthPercent = ref(42)
const isResizing = ref(false)
const containerRef = ref<HTMLElement | null>(null)
const originScrollRef = ref<HTMLElement | null>(null)
const resultScrollRef = ref<HTMLElement | null>(null)
const originRowRefs = ref<HTMLElement[]>([])
const resultRowRefs = ref<HTMLElement[]>([])
const originExpandRefs = ref<HTMLElement[]>([])
const resultExpandRefs = ref<HTMLElement[]>([])

const MIN_WIDTH = 18
const MAX_WIDTH = 80
let dividerStartX = 0
let dividerStartPercent = 0
let syncingScroll = ''

const hasOriginData = computed(() => {
  return pcbItemList.value.some(item => (item.originRowValues?.length || 0) > 0)
})

const isOriginVisible = computed(() => showOriginPanel.value && hasOriginData.value)

const originColumns = computed(() => {
  let max = 0
  for (const item of pcbItemList.value) {
    const len = item.originRowValues?.length || 0
    if (len > max) max = len
  }
  return Array.from({ length: Math.max(max, 1) }, (_, i) => i)
})

function getDesignator(item: PcbItem) {
  return item.referencePrefix || item.number?.[0] || '-'
}

function getOriginCellValue(item: PcbItem, colIndex: number) {
  return item.originRowValues?.[colIndex] || ''
}

function toggleRow(index: number) {
  if (expandedRows.value.has(index)) {
    expandedRows.value.delete(index)
  } else {
    expandedRows.value.add(index)
  }
  nextTick(syncRowHeights)
}

// 스크롤 동기화
function syncScroll(source: 'origin' | 'result') {
  if (syncingScroll) return
  const src = source === 'origin' ? originScrollRef.value : resultScrollRef.value
  const tgt = source === 'origin' ? resultScrollRef.value : originScrollRef.value
  if (!src || !tgt) return
  syncingScroll = source
  tgt.scrollTop = src.scrollTop
  requestAnimationFrame(() => { syncingScroll = '' })
}

// 드래그 리사이즈
function onDividerPointerDown(e: PointerEvent) {
  e.preventDefault()
  if (!containerRef.value) return
  dividerStartX = e.clientX
  dividerStartPercent = originWidthPercent.value
  isResizing.value = true
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'col-resize'
  window.addEventListener('pointermove', onDividerPointerMove)
  window.addEventListener('pointerup', onDividerPointerUp)
}

function onDividerPointerMove(e: PointerEvent) {
  if (!isResizing.value || !containerRef.value) return
  e.preventDefault()
  const rect = containerRef.value.getBoundingClientRect()
  const deltaX = e.clientX - dividerStartX
  const next = dividerStartPercent + (deltaX / rect.width) * 100
  originWidthPercent.value = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(next)))
}

function onDividerPointerUp() {
  if (!isResizing.value) return
  isResizing.value = false
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
  window.removeEventListener('pointermove', onDividerPointerMove)
  window.removeEventListener('pointerup', onDividerPointerUp)
}

// 행 높이 동기화
function syncRowHeights() {
  if (!isOriginVisible.value) return
  const originRows = originRowRefs.value
  const resultRows = resultRowRefs.value

  // 메인 행 초기화
  for (let i = 0; i < originRows.length; i++) {
    const o = originRows[i]
    const r = resultRows[i]
    if (o) o.style.height = ''
    if (r) r.style.height = ''
  }
  // 확장 행 초기화
  for (let i = 0; i < originExpandRefs.value.length; i++) {
    const oExp = originExpandRefs.value[i]
    const rExp = resultExpandRefs.value[i]
    if (oExp) oExp.style.height = ''
    if (rExp) rExp.style.height = ''
  }

  nextTick(() => {
    // 메인 행 동기화
    for (let i = 0; i < originRows.length; i++) {
      const oRow = originRows[i]
      const rRow = resultRows[i]
      if (!oRow || !rRow) continue
      const maxH = Math.max(oRow.offsetHeight, rRow.offsetHeight)
      oRow.style.height = `${maxH}px`
      rRow.style.height = `${maxH}px`
    }
    // 확장 행 동기화
    for (let i = 0; i < originExpandRefs.value.length; i++) {
      const oExp = originExpandRefs.value[i]
      const rExp = resultExpandRefs.value[i]
      if (!oExp || !rExp) continue
      const maxH = Math.max(oExp.offsetHeight, rExp.offsetHeight)
      oExp.style.height = `${maxH}px`
      rExp.style.height = `${maxH}px`
    }
  })
}

function setOriginRowRef(el: any, index: number) {
  if (el) originRowRefs.value[index] = el
}

function setResultRowRef(el: any, index: number) {
  if (el) resultRowRefs.value[index] = el
}

function setOriginExpandRef(el: any, index: number) {
  if (el) originExpandRefs.value[index] = el
}

function setResultExpandRef(el: any, index: number) {
  if (el) resultExpandRefs.value[index] = el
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
    nextTick(syncRowHeights)
  } catch (e) {
    console.error('Failed to fetch item:', e)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchItem()
})

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onDividerPointerMove)
  window.removeEventListener('pointerup', onDividerPointerUp)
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
      <button
        v-if="hasOriginData"
        @click="showOriginPanel = !showOriginPanel; nextTick(syncRowHeights)"
        class="cursor-pointer ml-auto rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        {{ showOriginPanel ? '원본 숨기기' : '원본 보기' }}
      </button>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>

    <div v-else-if="pcbItemList.length > 0" ref="containerRef" class="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
      <!-- 원본 데이터 패널 -->
      <div
        v-if="isOriginVisible"
        class="flex flex-col shrink-0"
        :style="{ width: `${originWidthPercent}%` }"
      >
        <div class="px-4 py-2 text-xs font-medium text-gray-500 bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          원본 데이터
        </div>
        <div
          ref="originScrollRef"
          class="overflow-auto flex-1"
          @scroll="syncScroll('origin')"
        >
          <table class="w-full text-sm text-left">
            <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 sticky top-0">
              <tr>
                <th v-for="col in originColumns" :key="col" class="px-3 py-2 font-medium whitespace-nowrap">
                  COL {{ col + 1 }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
              <template v-for="(item, index) in pcbItemList" :key="index">
                <tr
                  :ref="(el) => setOriginRowRef(el, index)"
                  class="hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                  @click="toggleRow(index)"
                >
                  <td
                    v-for="col in originColumns"
                    :key="col"
                    class="px-3 py-2 text-gray-700 dark:text-gray-300 whitespace-nowrap max-w-[150px] truncate"
                    :title="getOriginCellValue(item, col)"
                  >
                    {{ getOriginCellValue(item, col) || '-' }}
                  </td>
                </tr>
                <tr
                  v-if="expandedRows.has(index)"
                  :ref="(el) => setOriginExpandRef(el, index)"
                  class="bg-gray-50 dark:bg-gray-800/50"
                >
                  <td :colspan="originColumns.length" class="border-b border-gray-200 dark:border-gray-700"></td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 리사이즈 핸들 -->
      <div
        v-if="isOriginVisible"
        class="w-1.5 shrink-0 cursor-col-resize bg-gray-200 hover:bg-blue-400 transition-colors dark:bg-gray-600 dark:hover:bg-blue-500 select-none touch-none"
        :class="{ 'bg-blue-400 dark:bg-blue-500': isResizing }"
        @pointerdown="onDividerPointerDown"
      ></div>
      <!-- 드래그 중 iframe/embed 위에서 이벤트 유실 방지 오버레이 -->
      <div
        v-if="isResizing"
        class="fixed inset-0 z-50 cursor-col-resize"
      ></div>

      <!-- 매칭 결과 패널 -->
      <div
        class="flex flex-col min-w-0"
        :style="{ width: isOriginVisible ? `${100 - originWidthPercent}%` : '100%' }"
      >
        <div class="px-4 py-2 text-xs font-medium text-gray-500 bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          매칭 결과
        </div>
        <div
          ref="resultScrollRef"
          class="overflow-auto flex-1"
          @scroll="syncScroll('result')"
        >
          <table class="w-full text-sm text-left">
            <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700 sticky top-0">
              <tr>
                <th class="px-4 py-2 font-medium w-12"></th>
                <th class="px-4 py-2 font-medium w-14">LINE</th>
                <th class="px-4 py-2 font-medium w-28">DESIGNATOR</th>
                <th class="px-4 py-2 font-medium w-14 text-right">QTY</th>
                <th class="px-4 py-2 font-medium">MPN / MANUFACTURER</th>
                <th class="px-4 py-2 font-medium w-24">MATCH</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
              <template v-for="(item, index) in pcbItemList" :key="index">
                <tr
                  :ref="(el) => setResultRowRef(el, index)"
                  class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800 cursor-pointer"
                  @click="toggleRow(index)"
                >
                  <td class="px-4 py-2 text-gray-400">
                    <svg
                      class="h-3 w-3 transition-transform"
                      :class="{ 'rotate-90': expandedRows.has(index) }"
                      fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"
                    >
                      <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </td>
                  <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>
                  <td class="px-4 py-2 text-gray-900 font-medium dark:text-white">{{ getDesignator(item) }}</td>
                  <td class="px-4 py-2 text-gray-700 text-right dark:text-gray-300">{{ item.isPcb ? (item.qty || 1) : '-' }}</td>
                  <td class="px-4 py-2">
                    <div v-if="item.parts">
                      <p class="text-gray-900 dark:text-white">{{ item.parts.partName }}</p>
                      <p class="text-xs text-gray-500 dark:text-gray-400">{{ item.parts.manufacturerName }}</p>
                    </div>
                    <div v-else-if="item.isPcb" class="text-gray-400">—</div>
                  </td>
                  <td class="px-4 py-2">
                    <template v-if="item.isPcb">
                      <span
                        v-if="item.parts"
                        class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                      >Found</span>
                      <span
                        v-else
                        class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                      >Not Found</span>
                    </template>
                  </td>
                </tr>
                <!-- 확장 상세 -->
                <tr
                  v-if="expandedRows.has(index)"
                  :ref="(el) => setResultExpandRef(el, index)"
                >
                  <td colspan="6" class="px-4 py-3 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
                    <div v-if="item.parts" class="flex gap-4 items-start">
                      <div class="shrink-0 w-16 h-16 rounded-lg overflow-hidden flex items-center justify-center bg-gray-200 dark:bg-gray-700">
                        <img
                          v-if="item.parts.photoUrl"
                          :src="item.parts.photoUrl"
                          :alt="item.parts.partName"
                          class="max-w-full max-h-full object-contain"
                        />
                        <span v-else class="text-[10px] text-gray-500">No Image</span>
                      </div>
                      <div class="text-sm text-gray-700 dark:text-gray-300">
                        <p>{{ item.parts.description || 'No description' }}</p>
                        <p v-if="item.parts.packaging?.field1 || item.parts.packaging?.field2" class="text-xs text-gray-500 mt-1">
                          {{ item.parts.packaging?.field1 || '' }} {{ item.parts.packaging?.field2 || '' }}
                        </p>
                      </div>
                    </div>
                    <div v-else class="text-sm text-gray-400">매칭된 부품 정보가 없습니다.</div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div v-else class="py-12 text-center text-gray-400">데이터가 없습니다.</div>
  </div>
</template>
