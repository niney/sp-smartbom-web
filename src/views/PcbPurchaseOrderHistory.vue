<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { useCurrentUser } from '../composables/useCurrentUser'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import { resolveFileName } from '../types/pcbCart'
import type { PcbPartnerOrderDoc } from '../types/pcbPartnerOrderDoc'
import { partnerLabelOf, senderLabelOf, orderPriceText } from '../types/pcbPartnerOrderDoc'
import { eqActionFor, type EqRole } from '../types/pcbEqWorkflow'

const router = useRouter()
const { role, user } = useCurrentUser()
const { showToast } = useToast()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const isAdmin = computed(() => role.value === 'ADMIN')
const isMasterDealer = computed(() => role.value === 'MASTER_DEALER')
const myMbNo = computed(() => user.value?.mbNo ?? null)

// 마스터딜러 발주 내역: 견적건당 수주(관리자→MD)+발주(MD→하위) 묶음 (1행 표시)
interface PcbDocGroup {
  itId: string
  itName: string | null
  file: string | null
  ctQty: number | null
  mqty: string | null
  inbound: PcbPartnerOrderDoc | null
  outbound: PcbPartnerOrderDoc | null
}

const docs = ref<PcbPartnerOrderDoc[]>([])
const groups = ref<PcbDocGroup[]>([])
const currentPage = ref(1)
const pageSize = ref(10)
const totalCount = ref(0)
const loading = ref(false)
const searchQuery = ref('')

const totalPages = computed(() => Math.ceil(totalCount.value / pageSize.value))

// 마스터딜러 두 트랙: 하위 재발주(parent=나) vs 수주(관리자→나)
const isOutboundRow = (doc: PcbPartnerOrderDoc) =>
  isMasterDealer.value && myMbNo.value != null && doc.parentMbNo === myMbNo.value

// 거래처 표시 — 관리자/재발주는 발주 대상 협력사, 수주는 발주를 보낸 주체
const counterpartyOf = (doc: PcbPartnerOrderDoc) =>
  isAdmin.value || isOutboundRow(doc) ? partnerLabelOf(doc) : senderLabelOf(doc)

const fetchDocs = async () => {
  loading.value = true
  try {
    const params = new URLSearchParams({
      page: String(currentPage.value),
      size: String(pageSize.value),
    })
    if (searchQuery.value) {
      params.set('q', searchQuery.value)
    }
    const endpoint = isMasterDealer.value ? '_searchGrouped' : '_search'
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/${endpoint}?${params}`)
    const json = await res.json() as { result: boolean; data?: unknown; totalCount?: number }
    if (isMasterDealer.value) {
      groups.value = (json.data as PcbDocGroup[]) ?? []
    } else {
      docs.value = (json.data as PcbPartnerOrderDoc[]) ?? []
    }
    totalCount.value = json.totalCount ?? 0
  } catch (e) {
    console.error('PCB 발주 내역 조회 실패:', e)
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  currentPage.value = 1
  fetchDocs()
}

const goToPage = (page: number) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  fetchDocs()
}

const formatDate = (dateStr: string | null) => (dateStr ? moment(dateStr).format('YYYY-MM-DD') : '-')
const formatPrice = (price: number | null) => (price != null ? price.toLocaleString('ko-KR') + '원' : '-')

const goDetail = (doc: PcbPartnerOrderDoc) => {
  router.push({ name: 'PcbPurchaseOrderDetail', params: { id: String(doc.id) } })
}

// 마스터딜러 병합 행 — 클릭 시 수주(허브) 상세로. 수주가 없으면 발주로.
const goGroupDetail = (group: PcbDocGroup) => {
  const target = group.inbound ?? group.outbound
  if (target) router.push({ name: 'PcbPurchaseOrderDetail', params: { id: String(target.id) } })
}
const groupMargin = (group: PcbDocGroup): number | null => {
  if (group.inbound?.orderPrice == null || group.outbound?.orderPrice == null) return null
  return group.inbound.orderPrice - group.outbound.orderPrice
}
const subLabel = (group: PcbDocGroup) => (group.outbound ? partnerLabelOf(group.outbound) : '미발주')

// 마스터딜러 '하위 발주' 차례 — 관리자가 나에게 발주(발주접수)했고 아직 하위에 발주하지 않음
const mdMyTurn = (group: PcbDocGroup): boolean =>
  group.inbound?.status === '발주접수' && !group.outbound

// 이 발주서에서 내 EQ 역할 — 수주자(받은 쪽=mb_no) vs 발주자(관리자 직접/MD 재발주)
const eqRoleOf = (doc: PcbPartnerOrderDoc): EqRole | null => {
  // 마스터딜러는 다리 — 의무 EQ 차례 없음(상세에서 fallback 생산만). 목록 ⚡내차례 표시 안 함.
  if (isMasterDealer.value) return null
  if (myMbNo.value != null && doc.mbNo === myMbNo.value) return 'RECEIVER' // 협력사: 생산
  if (doc.parentMbNo === 0 && isAdmin.value) return 'ORDERER'             // 관리자: 승인(경유 발주서는 하위 상태 미러)
  return null
}
// 내 차례면 해야 할 액션 라벨, 아니면 빈 문자열
const myTurnLabel = (doc: PcbPartnerOrderDoc): string => {
  const a = eqActionFor(doc.status)
  return a != null && eqRoleOf(doc) === a.actor ? a.label : ''
}

// '내 차례만 보기' 필터 (현재 페이지 한정 — 서버 페이징이라 보조용)
const myTurnOnly = ref(false)
const displayDocs = computed(() => (myTurnOnly.value ? docs.value.filter((d) => myTurnLabel(d) !== '') : docs.value))
const myTurnCountOnPage = computed(() => docs.value.filter((d) => myTurnLabel(d) !== '').length)

// 발주 취소 — 발주 주체만(관리자=전체, MD=본인이 낸 재발주). 판매가/선정 상태는 건드리지 않음.
const canCancel = (doc: PcbPartnerOrderDoc) => isAdmin.value || isOutboundRow(doc)
const showCancelColumn = computed(() => isAdmin.value || isMasterDealer.value)
const canceling = ref(false)

const cancelDoc = async (doc: PcbPartnerOrderDoc) => {
  const shipWarn = doc.shipmentCount > 0 ? `\n진행 중인 선적 ${doc.shipmentCount}건(첨부 포함)도 함께 삭제됩니다.` : ''
  if (!confirm(`${partnerLabelOf(doc)} 발주(#${doc.id})를 취소합니다.${shipWarn}\n되돌릴 수 없습니다.`)) return
  if (canceling.value) return
  canceling.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/${doc.id}`, { method: 'DELETE' })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '발주 취소에 실패했습니다.', 'error')
      return
    }
    showToast(`발주(#${doc.id})를 취소했습니다.`, 'success')
    fetchDocs()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '발주 취소에 실패했습니다.', 'error')
  } finally {
    canceling.value = false
  }
}

const tableColspan = computed(() => 9 + (isMasterDealer.value ? 1 : 0) + (showCancelColumn.value ? 1 : 0))

onMounted(fetchDocs)
</script>

<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-6">
      <div class="flex items-center gap-3">
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">PCB 발주 내역</h1>
        <span class="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400">
          PCB
        </span>
        <span v-if="isMasterDealer" class="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-400">
          마스터딜러
        </span>
      </div>
      <span class="text-sm text-gray-500 dark:text-gray-400">총 {{ totalCount.toLocaleString() }}건</span>
    </div>

    <p v-if="isMasterDealer" class="text-xs text-gray-500 dark:text-gray-400 mb-4">
      수주(SamplePCB → 나)와 발주(나 → 하위 협력사)가 함께 표시됩니다.
    </p>

    <!-- 검색 -->
    <div class="flex items-center gap-3 mb-4">
      <div class="relative flex-1 max-w-md">
        <input
          v-model="searchQuery"
          @keyup.enter="handleSearch"
          type="text"
          placeholder="견적번호, 협력사명 검색"
          class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 pl-9 text-sm text-gray-700 placeholder-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:placeholder-gray-500"
        />
        <font-awesome-icon icon="magnifying-glass" class="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
      </div>
      <button
        @click="handleSearch"
        class="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
      >
        검색
      </button>
      <label v-if="!isMasterDealer" class="flex cursor-pointer select-none items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
        <input type="checkbox" v-model="myTurnOnly" class="h-4 w-4 cursor-pointer accent-indigo-600" />
        내 차례만
        <span v-if="myTurnCountOnPage" class="rounded-full bg-indigo-100 px-1.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">{{ myTurnCountOnPage }}</span>
      </label>
    </div>

    <!-- 마스터딜러: 견적건당 1행 (수주+발주 병합) -->
    <div v-if="isMasterDealer" class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-40">견적건</th>
            <th class="px-4 py-3 font-medium">거래처 (중개)</th>
            <th class="px-4 py-3 font-medium text-center w-20">수량</th>
            <th class="px-4 py-3 font-medium text-right w-52">수주가 → 발주가</th>
            <th class="px-4 py-3 font-medium w-24">상태</th>
            <th class="px-4 py-3 font-medium text-center w-28">선적</th>
            <th class="px-4 py-3 font-medium text-center w-20">관리</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading">
            <td colspan="7" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="groups.length === 0">
            <td colspan="7" class="px-4 py-12 text-center text-gray-400">데이터가 없습니다.</td>
          </tr>
          <tr
            v-else
            v-for="group in groups"
            :key="group.itId"
            @click="goGroupDetail(group)"
            class="cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-gray-800"
            :class="mdMyTurn(group) ? 'border-l-2 border-indigo-500 bg-indigo-50/30 dark:bg-indigo-500/5' : ''"
          >
            <td class="px-4 py-3">
              <div class="font-medium text-gray-900 dark:text-white">Q{{ group.itId }}</div>
              <a
                v-if="group.file"
                :href="`${samplepcbUrl}${group.file}`"
                target="_blank"
                rel="noopener"
                @click.stop
                class="text-xs text-indigo-600 hover:underline dark:text-indigo-400"
                style="word-break: break-all"
              >{{ resolveFileName(group.file) }}</a>
              <div v-else-if="group.itName" class="text-xs text-gray-500 dark:text-gray-400">{{ group.itName }}</div>
            </td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300 whitespace-nowrap">
              <span class="text-gray-500 dark:text-gray-400">SamplePCB</span>
              <span class="mx-1 text-gray-300 dark:text-gray-600">→</span>
              <span class="font-medium text-violet-700 dark:text-violet-400">나</span>
              <span class="mx-1 text-gray-300 dark:text-gray-600">→</span>
              <span :class="group.outbound ? 'text-gray-900 dark:text-white' : 'text-amber-600 dark:text-amber-400'">{{ subLabel(group) }}</span>
            </td>
            <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{{ group.ctQty ?? '-' }}</td>
            <td class="px-4 py-3 text-right tabular-nums">
              <span class="text-gray-900 dark:text-white">{{ formatPrice(group.inbound?.orderPrice ?? null) }}</span>
              <span class="mx-1 text-gray-300 dark:text-gray-600">→</span>
              <span class="text-gray-900 dark:text-white">{{ formatPrice(group.outbound?.orderPrice ?? null) }}</span>
              <div v-if="groupMargin(group) != null" class="text-[11px] text-emerald-600 dark:text-emerald-400">마진 {{ formatPrice(groupMargin(group)) }}</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <span v-if="group.inbound" class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(group.inbound.status)">
                {{ group.inbound.status }}
              </span>
              <span v-else class="text-gray-400">-</span>
              <div v-if="mdMyTurn(group)" class="mt-1">
                <span class="inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">⚡ 하위 발주</span>
              </div>
            </td>
            <td class="px-4 py-3 text-center text-xs">
              <template v-if="group.inbound">
                <span v-if="group.inbound.shipmentCount === 0" class="text-gray-400">미시작</span>
                <span v-else-if="group.inbound.doneCount === group.inbound.shipmentCount" class="font-medium text-emerald-600 dark:text-emerald-400">완료</span>
                <span v-else class="text-gray-700 dark:text-gray-300">{{ group.inbound.doneCount }}/{{ group.inbound.shipmentCount }} 완료</span>
              </template>
              <span v-else class="text-gray-400">-</span>
            </td>
            <td class="px-4 py-3 text-center">
              <button
                v-if="group.outbound"
                @click.stop="cancelDoc(group.outbound)"
                :disabled="canceling"
                class="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
              >
                발주 취소
              </button>
              <span v-else class="text-xs text-gray-400">-</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 관리자/협력사: 플랫 목록 -->
    <div v-else class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
          <tr>
            <th class="px-4 py-3 font-medium w-24">발주번호</th>
            <th class="px-4 py-3 font-medium">견적건</th>
            <th v-if="isMasterDealer" class="px-4 py-3 font-medium w-24">구분</th>
            <th class="px-4 py-3 font-medium">{{ isAdmin ? '협력사' : '거래처' }}</th>
            <th class="px-4 py-3 font-medium text-center w-20">수량</th>
            <th class="px-4 py-3 font-medium text-right w-32">발주가</th>
            <th class="px-4 py-3 font-medium w-36">결제조건</th>
            <th class="px-4 py-3 font-medium w-24">상태</th>
            <th class="px-4 py-3 font-medium text-center w-28">선적</th>
            <th class="px-4 py-3 font-medium w-28">발주일</th>
            <th v-if="showCancelColumn" class="px-4 py-3 font-medium text-center w-20">관리</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
          <tr v-if="loading">
            <td :colspan="tableColspan" class="px-4 py-12 text-center text-gray-400">불러오는 중...</td>
          </tr>
          <tr v-else-if="displayDocs.length === 0">
            <td :colspan="tableColspan" class="px-4 py-12 text-center text-gray-400">{{ myTurnOnly ? '이 페이지에 내 차례인 발주가 없습니다.' : '데이터가 없습니다.' }}</td>
          </tr>
          <tr
            v-else
            v-for="doc in displayDocs"
            :key="doc.id"
            @click="goDetail(doc)"
            class="cursor-pointer transition-colors"
            :class="myTurnLabel(doc)
              ? 'bg-indigo-50/70 hover:bg-indigo-100/70 dark:bg-indigo-500/[0.08] dark:hover:bg-indigo-500/15'
              : 'hover:bg-gray-50 dark:hover:bg-gray-800'"
          >
            <td
              class="px-4 py-3 font-medium text-gray-900 dark:text-white"
              :class="myTurnLabel(doc) ? 'border-l-2 border-indigo-500' : ''"
            >{{ doc.id }}</td>
            <td class="px-4 py-3">
              <div class="font-medium text-gray-900 dark:text-white">Q{{ doc.itId }}</div>
              <a
                v-if="doc.file"
                :href="`${samplepcbUrl}${doc.file}`"
                target="_blank"
                rel="noopener"
                @click.stop
                class="text-xs text-indigo-600 hover:underline dark:text-indigo-400"
                style="word-break: break-all"
              >{{ resolveFileName(doc.file) }}</a>
              <div v-else-if="doc.itName" class="text-xs text-gray-500 dark:text-gray-400">{{ doc.itName }}</div>
            </td>
            <td v-if="isMasterDealer" class="px-4 py-3">
              <span
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
                :class="isOutboundRow(doc)
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'"
              >
                {{ isOutboundRow(doc) ? '발주' : '수주' }}
              </span>
            </td>
            <td class="px-4 py-3 text-gray-900 dark:text-white">{{ counterpartyOf(doc) }}</td>
            <td class="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{{ doc.ctQty ?? '-' }}</td>
            <td class="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{{ orderPriceText(doc) }}</td>
            <td class="px-4 py-3 text-gray-700 dark:text-gray-300">
              {{ doc.paymentTerms || '-' }}
              <span v-if="doc.remittedAt" class="ml-1 text-xs text-emerald-600 dark:text-emerald-400">송금완료</span>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(doc.status)">
                {{ doc.status }}
              </span>
              <div v-if="myTurnLabel(doc)" class="mt-1">
                <span class="inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">⚡ {{ myTurnLabel(doc) }}</span>
              </div>
            </td>
            <td class="px-4 py-3 text-center text-xs">
              <span v-if="doc.shipmentCount === 0" class="text-gray-400">미시작</span>
              <span v-else-if="doc.doneCount === doc.shipmentCount" class="font-medium text-emerald-600 dark:text-emerald-400">완료</span>
              <span v-else class="text-gray-700 dark:text-gray-300">{{ doc.doneCount }}/{{ doc.shipmentCount }} 완료</span>
            </td>
            <td class="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap">{{ formatDate(doc.writeDate) }}</td>
            <td v-if="showCancelColumn" class="px-4 py-3 text-center">
              <button
                v-if="canCancel(doc)"
                @click.stop="cancelDoc(doc)"
                :disabled="canceling"
                class="cursor-pointer rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
              >
                취소
              </button>
              <span v-else class="text-xs text-gray-400">-</span>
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

    <ToastMessage />
  </div>
</template>
