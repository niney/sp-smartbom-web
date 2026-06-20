<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { moneyWithSub } from '../utils/currency'
import { useCurrentUser } from '../composables/useCurrentUser'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { role } = useCurrentUser()
const isAdmin = computed(() => role.value === 'ADMIN')

interface PcbPartnerOrder {
  id: number
  itId: string
  partnerMbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  status: string
  price: number | null
  currency?: string | null
  priceOriginal?: number | null
  subCurrency?: string | null
  subPriceOriginal?: number | null
  memo: string | null
  writeDate: string
  modifyDate: string | null
  itName: string | null
  file: string | null
  ctStatus: string | null
  ctQty: number | null
  mqty: string | null
}

// 관리자용 견적건 그룹
interface PcbRfqGroup {
  itId: string
  itName: string | null
  file: string | null
  ctStatus: string | null
  ctQty: number | null
  mqty: string | null
  latestWriteDate: string | null
  partnerOrders: PcbPartnerOrder[]
}

interface PagingResponse<T> {
  result: boolean
  data: T[]
  totalCount: number
  currentPage: number
  size: number
  offset: number
  message?: string
}

const STATUS_OPTIONS = ['협력사 견적요청', '협력사 견적완료']

const orders = ref<PcbPartnerOrder[]>([])
const groups = ref<PcbRfqGroup[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)
const statusFilter = ref('')
const searchQuery = ref('')

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchOrders = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    if (statusFilter.value) params.set('status', statusFilter.value)
    if (searchQuery.value.trim()) params.set('q', searchQuery.value.trim())

    const endpoint = isAdmin.value ? '_searchGrouped' : '_search'
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/${endpoint}?${params}`)
    if (isAdmin.value) {
      const json: PagingResponse<PcbRfqGroup> = await res.json()
      groups.value = json.data ?? []
      totalCount.value = json.totalCount ?? 0
    } else {
      const json: PagingResponse<PcbPartnerOrder> = await res.json()
      orders.value = json.data ?? []
      totalCount.value = json.totalCount ?? 0
    }
  } catch (e) {
    console.error('PCB RFQ 목록 조회 실패:', e)
  } finally {
    loading.value = false
  }
}

const applySearch = () => {
  currentPage.value = 1
  fetchOrders()
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchOrders()
}

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
}

// 견적가 표시 — 주화폐 정본(USD$/KRW원) + 부화폐(위안화) 병기. USD 견적은 선정 전 price(KRW)가 null이라 원본 사용 필수.
const quotePriceText = (q: { currency?: string | null; priceOriginal?: number | null; price: number | null; subCurrency?: string | null; subPriceOriginal?: number | null }) =>
  moneyWithSub(q.currency, q.priceOriginal, q.price, q.subCurrency, q.subPriceOriginal)

const resolveFileName = (file: string | null) => {
  if (!file) return ''
  const parts = file.split('/')
  return parts[parts.length - 1] ?? ''
}

const qtyDisplay = (row: { mqty: string | null; ctQty: number | null }) => {
  if (row.mqty) return row.mqty
  if (row.ctQty != null) return String(row.ctQty)
  return '-'
}

const completedCount = (group: PcbRfqGroup) =>
  group.partnerOrders.filter(o => o.status === '협력사 견적완료').length

onMounted(fetchOrders)
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">PCB RFQ 내역</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
          PCB
        </span>
      </div>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
    </div>

    <!-- 검색/필터 -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <select
        v-model="statusFilter"
        @change="applySearch"
        class="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
      >
        <option value="">전체 상태</option>
        <option v-for="s in STATUS_OPTIONS" :key="s" :value="s">{{ s }}</option>
      </select>
      <input
        v-model="searchQuery"
        @keyup.enter="applySearch"
        type="text"
        :placeholder="isAdmin ? '견적번호 / 협력사명 검색' : '견적번호 검색'"
        class="w-64 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 placeholder-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
      />
      <button
        @click="applySearch"
        class="cursor-pointer rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
      >
        검색
      </button>
    </div>

    <!-- ===== 관리자: 견적건 그룹 뷰 ===== -->
    <div v-if="isAdmin" class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-40">협력사</th>
            <th class="px-4 py-3 font-medium w-32">상태</th>
            <th class="px-4 py-3 font-medium text-right w-32">견적가</th>
            <th class="px-4 py-3 font-medium">메모</th>
            <th class="px-4 py-3 font-medium w-28">접수일</th>
            <th class="px-4 py-3 font-medium w-28">견적일</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="loading">
            <td colspan="6" class="px-4 py-12 text-center text-gray-400">로딩 중...</td>
          </tr>
          <tr v-else-if="groups.length === 0">
            <td colspan="6" class="px-4 py-12 text-center text-gray-400">PCB 견적요청 내역이 없습니다.</td>
          </tr>
          <template v-else v-for="group in groups" :key="group.itId">
            <!-- 견적건 그룹 헤더 행 -->
            <tr class="border-t border-gray-200 bg-gray-50/80 dark:border-gray-700 dark:bg-gray-800/60">
              <td colspan="6" class="px-4 py-2.5">
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <router-link
                    :to="{ name: 'PcbReviewDetail', params: { itId: group.itId } }"
                    class="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Q{{ group.itId }}
                  </router-link>
                  <span class="font-medium text-gray-900 dark:text-white">{{ group.itName || '-' }}</span>
                  <span v-if="resolveFileName(group.file)" class="text-xs text-gray-500 dark:text-gray-400" style="word-break: break-all">
                    {{ resolveFileName(group.file) }}
                  </span>
                  <span class="text-xs text-gray-500 dark:text-gray-400">수량 {{ qtyDisplay(group) }}</span>
                  <span class="text-xs text-gray-500 dark:text-gray-400">접수 {{ formatDate(group.latestWriteDate) }}</span>
                  <span class="ml-auto rounded-full bg-cyan-100 px-2 py-0.5 text-xs font-medium text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
                    협력사 {{ group.partnerOrders.length }} · 견적완료 {{ completedCount(group) }}
                  </span>
                </div>
              </td>
            </tr>
            <!-- 협력사 하위 행 -->
            <tr
              v-for="po in group.partnerOrders"
              :key="po.id"
              class="divide-gray-100 hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
            >
              <td class="px-4 py-2.5 pl-8 text-gray-900 dark:text-white">
                {{ po.partnerCompanyName || po.partnerName || po.partnerMbNo }}
              </td>
              <td class="px-4 py-2.5">
                <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(po.status)">
                  {{ po.status }}
                </span>
              </td>
              <td class="px-4 py-2.5 text-right tabular-nums text-gray-900 dark:text-white">{{ quotePriceText(po) }}</td>
              <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300" style="word-break: break-word">{{ po.memo || '-' }}</td>
              <td class="px-4 py-2.5 text-gray-500 dark:text-gray-400">{{ formatDate(po.writeDate) }}</td>
              <td class="px-4 py-2.5 text-gray-500 dark:text-gray-400">{{ po.status === '협력사 견적완료' ? formatDate(po.modifyDate) : '-' }}</td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <!-- ===== 협력사: 플랫 목록 뷰 ===== -->
    <div v-else class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-28">접수일</th>
            <th class="px-4 py-3 font-medium w-32">PCB 견적번호</th>
            <th class="px-4 py-3 font-medium">아이템 / 파일</th>
            <th class="px-4 py-3 font-medium text-center w-20">수량</th>
            <th class="px-4 py-3 font-medium text-right w-32">견적가</th>
            <th class="px-4 py-3 font-medium w-32">상태</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading">
            <td colspan="6" class="px-4 py-12 text-center text-gray-400">로딩 중...</td>
          </tr>
          <tr v-else-if="orders.length === 0">
            <td colspan="6" class="px-4 py-12 text-center text-gray-400">PCB 견적요청 내역이 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="order in orders"
            :key="order.id"
            class="hover:bg-gray-50 transition-colors dark:hover:bg-gray-800"
          >
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400">{{ formatDate(order.writeDate) }}</td>
            <td class="px-4 py-3">
              <router-link
                :to="{ name: 'PcbRfqDetail', params: { id: order.id } }"
                class="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Q{{ order.itId }}
              </router-link>
            </td>
            <td class="px-4 py-3">
              <div class="font-medium text-gray-900 dark:text-white">{{ order.itName || '-' }}</div>
              <div v-if="resolveFileName(order.file)" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400" style="word-break: break-all">
                {{ resolveFileName(order.file) }}
              </div>
            </td>
            <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{{ qtyDisplay(order) }}</td>
            <td class="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{{ quotePriceText(order) }}</td>
            <td class="px-4 py-3">
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(order.status)">
                {{ order.status }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 페이지네이션 -->
    <div v-if="totalPages > 1" class="flex items-center justify-center gap-1 mt-6">
      <button
        @click="goToPage(currentPage - 1)"
        :disabled="currentPage === 1"
        class="px-3 py-1.5 rounded text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        이전
      </button>
      <template v-for="page in totalPages" :key="page">
        <button
          v-if="page === 1 || page === totalPages || (page >= currentPage - 2 && page <= currentPage + 2)"
          @click="goToPage(page)"
          class="px-3 py-1.5 rounded text-sm border"
          :class="page === currentPage
            ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white'
            : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700'"
        >
          {{ page }}
        </button>
        <span
          v-else-if="page === currentPage - 3 || page === currentPage + 3"
          class="px-1 text-gray-400"
        >...</span>
      </template>
      <button
        @click="goToPage(currentPage + 1)"
        :disabled="currentPage === totalPages"
        class="px-3 py-1.5 rounded text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        다음
      </button>
    </div>
  </div>
</template>
