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
const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')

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
  subCount?: number | null      // 마스터딜러 전용: 하위에 보낸 요청 수
  subQuotedCount?: number | null // 마스터딜러 전용: 하위 견적 제출 수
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

// 처리할 것 / 처리한 것 섹션 (협력사·마스터딜러 플랫 뷰)
const PENDING_STATUS = '협력사 견적요청'
const DONE_STATUSES = '협력사 견적완료,견적완료,미선정'
const PENDING_SIZE = 200 // 처리할 것(미응답)은 전량 로드 — 페이지 경계에 안 잘리게

// 관리자 그룹 뷰: 선정 전(요청/완료) 전량 + 선정 완료(견적완료) 페이징
// 선정 시 나머지가 모두 '미선정'으로 바뀌므로 선정 전/후 그룹의 status 집합은 겹치지 않는다
const PENDING_GROUP_STATUSES = '협력사 견적요청,협력사 견적완료'
const SELECTED_STATUS = '견적완료'

const pendingOrders = ref<PcbPartnerOrder[]>([])
const doneOrders = ref<PcbPartnerOrder[]>([])
const pendingTotal = ref(0)
const pendingGroups = ref<PcbRfqGroup[]>([]) // 관리자: 선정 전 그룹(전량) — client-side로 대기/선정해야함 분류
const doneGroups = ref<PcbRfqGroup[]>([])    // 관리자: 선정 완료 그룹(페이징)
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)
const searchQuery = ref('')

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

const fetchOrders = async () => {
  loading.value = true
  try {
    const q = searchQuery.value.trim()
    if (isAdmin.value) {
      // 선정 전 그룹(전량) + 선정 완료 그룹(페이징) 병렬 조회
      const pendingParams = new URLSearchParams({ page: '1', size: String(PENDING_SIZE), status: PENDING_GROUP_STATUSES })
      const doneParams = new URLSearchParams({ page: String(currentPage.value), size: String(pageSize.value), status: SELECTED_STATUS })
      if (q) { pendingParams.set('q', q); doneParams.set('q', q) }
      const [pendingRes, doneRes] = await Promise.all([
        authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/_searchGrouped?${pendingParams}`),
        authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/_searchGrouped?${doneParams}`),
      ])
      const pendingJson: PagingResponse<PcbRfqGroup> = await pendingRes.json()
      const doneJson: PagingResponse<PcbRfqGroup> = await doneRes.json()
      pendingGroups.value = pendingJson.data ?? []
      doneGroups.value = doneJson.data ?? []
      totalCount.value = doneJson.totalCount ?? 0 // 페이징은 선정 완료 기준
    } else {
      // 협력사·마스터딜러: 처리할 것(전량) + 처리한 것(페이징) 두 섹션을 병렬 조회
      const pendingParams = new URLSearchParams({ page: '1', size: String(PENDING_SIZE), status: PENDING_STATUS })
      const doneParams = new URLSearchParams({ page: String(currentPage.value), size: String(pageSize.value), status: DONE_STATUSES })
      if (q) { pendingParams.set('q', q); doneParams.set('q', q) }
      const [pendingRes, doneRes] = await Promise.all([
        authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/_search?${pendingParams}`),
        authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/_search?${doneParams}`),
      ])
      const pendingJson: PagingResponse<PcbPartnerOrder> = await pendingRes.json()
      const doneJson: PagingResponse<PcbPartnerOrder> = await doneRes.json()
      pendingOrders.value = pendingJson.data ?? []
      doneOrders.value = doneJson.data ?? []
      pendingTotal.value = pendingJson.totalCount ?? 0
      totalCount.value = doneJson.totalCount ?? 0 // 페이징은 처리한 것 기준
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

// 상단 총건수 — 관리자는 선정 전 그룹 + 선정 완료, 협력사·마스터딜러는 처리할 것 + 처리한 것
const headerCount = computed(() =>
  isAdmin.value ? pendingGroups.value.length + totalCount.value : pendingTotal.value + totalCount.value)

// 관리자 그룹 뷰의 3섹션 — 선정 전(전량)을 client-side로 대기/선정해야함 분류 + 선정 완료(페이징)
const adminSections = computed(() => {
  const hasQuote = (g: PcbRfqGroup) => g.partnerOrders.some(o => o.status === '협력사 견적완료')
  const waiting = pendingGroups.value.filter(g => !hasQuote(g))
  const toSelect = pendingGroups.value.filter(g => hasQuote(g))
  return [
    { key: 'wait', icon: '⏳', title: '협력사 견적 대기', groups: waiting, total: waiting.length, emptyText: '대기 중인 견적건이 없습니다.', highlight: false },
    { key: 'select', icon: '🎯', title: '선정해야 함', groups: toSelect, total: toSelect.length, emptyText: '선정할 견적건이 없습니다.', highlight: true },
    { key: 'done', icon: '✅', title: '선정 완료', groups: doneGroups.value, total: totalCount.value, emptyText: '선정 완료된 견적건이 없습니다.', highlight: false },
  ]
})

// 협력사·마스터딜러 플랫 뷰의 섹션 (페이징은 '처리한 것'에만 — 템플릿 하단 공통 페이지네이션)
// 협력사: 처리할 것 / 처리한 것
// 마스터딜러: 받은요청을 하위 진행으로 세분(협력사에게 요청 / 견적 대기 / 선정해야 함) + 처리한 것
const sections = computed(() => {
  const doneSection = { key: 'done', icon: '✅', title: '처리한 것', rows: doneOrders.value, total: totalCount.value, emptyText: '처리한 견적이 없습니다.', highlight: false }
  if (isMasterDealer.value) {
    const p = pendingOrders.value
    const sub = (o: PcbPartnerOrder) => o.subCount ?? 0
    const quoted = (o: PcbPartnerOrder) => o.subQuotedCount ?? 0
    const toRequest = p.filter(o => sub(o) === 0)
    const waiting = p.filter(o => sub(o) > 0 && quoted(o) === 0)
    const toSelect = p.filter(o => quoted(o) > 0)
    return [
      { key: 'sub-request', icon: '📤', title: '협력사에게 요청', rows: toRequest, total: toRequest.length, emptyText: '하위에 요청할 건이 없습니다.', highlight: true },
      { key: 'sub-wait', icon: '⏳', title: '협력사 견적 대기', rows: waiting, total: waiting.length, emptyText: '대기 중인 건이 없습니다.', highlight: false },
      { key: 'sub-select', icon: '🎯', title: '선정해야 함', rows: toSelect, total: toSelect.length, emptyText: '선정할 견적이 없습니다.', highlight: true },
      doneSection,
    ]
  }
  return [
    { key: 'pending', icon: '📥', title: '처리할 것', rows: pendingOrders.value, total: pendingTotal.value, emptyText: '처리할 견적요청이 없습니다.', highlight: true },
    doneSection,
  ]
})

// 섹션 접기 — '내 차례'(highlight) 기본 펼침, 그 외(처리한 것/대기/선정완료 등 나와 무관)는 기본 접힘.
// 헤더 클릭으로 토글(override). key는 고정이라 페이지/검색 변경에도 상태 유지.
const collapsedOverride = ref<Record<string, boolean>>({})
const isExpanded = (sec: { key: string; highlight: boolean }): boolean =>
  collapsedOverride.value[sec.key] ?? sec.highlight
const toggleSection = (sec: { key: string; highlight: boolean }) => {
  collapsedOverride.value = { ...collapsedOverride.value, [sec.key]: !isExpanded(sec) }
}

onMounted(fetchOrders)
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">PCB 견적 현황</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
          PCB
        </span>
      </div>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ headerCount.toLocaleString() }}건</span>
    </div>

    <!-- 검색 (상태는 아래 섹션으로 분리) -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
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

    <!-- ===== 관리자: 견적건 그룹 뷰 (대기 / 선정해야 함 / 선정 완료) ===== -->
    <div v-if="isAdmin" class="space-y-6">
      <section
        v-for="sec in adminSections"
        :key="sec.key"
        :class="sec.key === 'done' ? 'opacity-60 transition-opacity hover:opacity-100' : ''"
      >
        <!-- 내 차례: 인디고 헤더 바 -->
        <div
          v-if="sec.highlight"
          class="flex cursor-pointer items-center gap-2 bg-indigo-600 px-4 py-2 text-white"
          :class="isExpanded(sec) ? 'rounded-t-lg' : 'rounded-lg'"
          @click="toggleSection(sec)"
        >
          <span class="text-[10px] opacity-80">{{ isExpanded(sec) ? '▾' : '▸' }}</span>
          <h2 class="text-sm font-semibold">{{ sec.icon }} {{ sec.title }}</h2>
          <span class="ml-auto inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">⚡ 내 차례 · {{ sec.total }}</span>
        </div>
        <!-- 그 외: 일반 헤더 (기본 접힘) -->
        <div v-else class="mb-2 flex cursor-pointer items-center gap-2" @click="toggleSection(sec)">
          <span class="text-[10px] text-gray-400">{{ isExpanded(sec) ? '▾' : '▸' }}</span>
          <h2 class="text-sm font-semibold text-gray-900 dark:text-white">{{ sec.icon }} {{ sec.title }}</h2>
          <span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-300">{{ sec.total }}</span>
        </div>
        <div
          v-show="isExpanded(sec)"
          class="overflow-x-auto border dark:border-gray-700"
          :class="sec.highlight
            ? 'rounded-b-lg border-t-0 border-indigo-200 dark:border-indigo-500/40'
            : 'rounded-lg border-gray-200'"
        >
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
              <tr v-else-if="sec.groups.length === 0">
                <td colspan="6" class="px-4 py-12 text-center text-gray-400">{{ sec.emptyText }}</td>
              </tr>
              <template v-else v-for="group in sec.groups" :key="group.itId">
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
      </section>
    </div>

    <!-- ===== 협력사·마스터딜러: 처리할 것 / 처리한 것 섹션 ===== -->
    <div v-else class="space-y-6">
      <section
        v-for="sec in sections"
        :key="sec.key"
        :class="sec.key === 'done' ? 'opacity-60 transition-opacity hover:opacity-100' : ''"
      >
        <!-- 내 차례: 인디고 헤더 바 -->
        <div
          v-if="sec.highlight"
          class="flex cursor-pointer items-center gap-2 bg-indigo-600 px-4 py-2 text-white"
          :class="isExpanded(sec) ? 'rounded-t-lg' : 'rounded-lg'"
          @click="toggleSection(sec)"
        >
          <span class="text-[10px] opacity-80">{{ isExpanded(sec) ? '▾' : '▸' }}</span>
          <h2 class="text-sm font-semibold">{{ sec.icon }} {{ sec.title }}</h2>
          <span class="ml-auto inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">⚡ 내 차례 · {{ sec.total }}</span>
        </div>
        <!-- 그 외: 일반 헤더 (기본 접힘) -->
        <div v-else class="mb-2 flex cursor-pointer items-center gap-2" @click="toggleSection(sec)">
          <span class="text-[10px] text-gray-400">{{ isExpanded(sec) ? '▾' : '▸' }}</span>
          <h2 class="text-sm font-semibold text-gray-900 dark:text-white">{{ sec.icon }} {{ sec.title }}</h2>
          <span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-300">{{ sec.total }}</span>
        </div>
        <div
          v-show="isExpanded(sec)"
          class="overflow-x-auto border dark:border-gray-700"
          :class="sec.highlight
            ? 'rounded-b-lg border-t-0 border-indigo-200 dark:border-indigo-500/40'
            : 'rounded-lg border-gray-200'"
        >
          <table class="w-full text-sm text-left">
            <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
              <tr>
                <th class="px-4 py-3 font-medium w-28">접수일</th>
                <th class="px-4 py-3 font-medium w-32">PCB 견적번호</th>
                <th class="px-4 py-3 font-medium">파일</th>
                <th class="px-4 py-3 font-medium text-center w-20">수량</th>
                <th class="px-4 py-3 font-medium text-right w-32">견적가</th>
                <th class="px-4 py-3 font-medium w-32">상태</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
              <tr v-if="loading">
                <td colspan="6" class="px-4 py-12 text-center text-gray-400">로딩 중...</td>
              </tr>
              <tr v-else-if="sec.rows.length === 0">
                <td colspan="6" class="px-4 py-12 text-center text-gray-400">{{ sec.emptyText }}</td>
              </tr>
              <tr
                v-else
                v-for="order in sec.rows"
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
                  <span v-if="resolveFileName(order.file)" class="text-gray-700 dark:text-gray-300" style="word-break: break-all">{{ resolveFileName(order.file) }}</span>
                  <span v-else class="text-gray-400">-</span>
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
      </section>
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
