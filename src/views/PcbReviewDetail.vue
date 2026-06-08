<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

interface PriceSummary {
  sellPrice: number
  vatPrice: number
  sendCost: number
  totalPrice: number
}

interface PcbCartDetail {
  ctId: number
  itId: string
  itName: string
  ctTime: string
  ctQty: number
  ctStatus: string
  ctSendCost: number
  itScType: number
  itBasic: string
  itPrice: number
  caId: string
  // PCB 스펙
  file: string
  length: string
  width: string
  layers: string
  qty: string
  pcbThickness: string
  material: string
  panel: string
  minTraceSpacing: string
  minHole: string
  solderMask: string
  silkscreen: string
  surfaceFinish: string
  viaProcess: string
  copperWeights: string
  kindpcb: string
  goldfingers: string
  finishedCopperAdvance: string
  menu: string
  status: string
  diffDesign: string
  impedence: string
  etest: string
  halfHole: string
  stiffener: string
  tape3m: string
  framework: string
  stencilSide: string
  stThickness: string
  fiducial: string
  electrop: string
  eta: string
  metalCore: string
  edgerail: string
  placeOfOrigin: string
  size: string
  cutting: string
  mqty: string
  orderCategory: string
  // 상품 담당자
  itCompanyName: string
  itMemberName: string
  itMemberTel: string
  itMemberMail: string
  writeDate: string
  // 주문자
  name: string
  email: string
  phone: string
  mb1: string
  mb2: string
  // 가격 합계
  priceSummary: PriceSummary | null
}

interface DetailResponse {
  result: boolean
  data: PcbCartDetail | null
  message?: string
}

const itId = route.params.itId as string
const loading = ref(false)
const error = ref<string | null>(null)
const detail = ref<PcbCartDetail | null>(null)

const fetchDetail = async () => {
  loading.value = true
  error.value = null
  try {
    const res = await authFetch(`${searchServerUrl}/api/g5ShopCarts/byItId/${encodeURIComponent(itId)}`)
    const json: DetailResponse = await res.json()
    if (!json.result || !json.data) {
      error.value = json.message || '데이터를 찾을 수 없습니다.'
      return
    }
    detail.value = json.data
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

onMounted(fetchDetail)

// 회사명 fallback (PHP estimate_header.php:275-278)
const companyName = computed(() => {
  const d = detail.value
  if (!d) return ''
  if (d.itCompanyName) return d.itCompanyName
  if (d.mb1 === '기업' && d.mb2) return d.mb2
  return ''
})

const memberName = computed(() => detail.value?.itMemberName || detail.value?.name || '')
const memberTel = computed(() => detail.value?.itMemberTel || detail.value?.phone || '')
const memberMail = computed(() => detail.value?.itMemberMail || detail.value?.email || '')

// 파일명 basename (PHP estimate_header.php:283)
const fileName = computed(() => {
  const f = detail.value?.file
  if (!f) return ''
  const parts = f.split('/')
  return parts[parts.length - 1] || f
})

const orderNumber = computed(() => detail.value ? 'Q' + detail.value.itId : '')

const writeDate = computed(() =>
  detail.value?.writeDate ? moment(detail.value.writeDate).format('YYYY-MM-DD HH:mm') : ''
)

const formatPrice = (price: number | undefined | null) =>
  (price ?? 0).toLocaleString('ko-KR')

// PCB 구분 수량 셀: "mqty/qty" 또는 "qty"
const qtyDisplay = computed(() => {
  const d = detail.value
  if (!d) return ''
  if (d.mqty) return `${d.mqty}/${d.qty || ''}`
  return d.qty || ''
})

// PCB 스펙 행 정의 — PHP estimate_form_ca10.php 순서 그대로
// 값이 truthy인 행만 표시 (PHP isset && !empty)
interface SpecRow {
  label: string
  key?: keyof PcbCartDetail
  composite?: (d: PcbCartDetail) => string
  showWhen?: (d: PcbCartDetail) => boolean
  colspan?: number
}

const SPEC_ROWS: SpecRow[] = [
  { label: 'PCB구분',
    composite: (d) => d.menu + (d.orderCategory ? `(${d.orderCategory})` : ''),
    showWhen: (d) => !!d.menu },
  { label: 'PCB선택',     key: 'material' },
  { label: 'PCB재료',     key: 'kindpcb' },
  { label: '메탈코어위치', key: 'metalCore' },
  { label: 'PCB크기',
    composite: (d) => `${d.width} X ${d.length}`,
    showWhen: (d) => !!(d.width && d.length) },
  { label: 'PCB층수',     key: 'layers' },
  { label: 'PCB두께',     key: 'pcbThickness' },
  { label: 'PCB색상',     key: 'solderMask' },
  { label: '실크색상',    key: 'silkscreen' },
  { label: '표면처리',    key: 'surfaceFinish' },
  { label: '동박두께',    key: 'copperWeights' },
  { label: '내부동박두께', key: 'finishedCopperAdvance' },
  { label: '최소트랙공간', key: 'minTraceSpacing' },
  { label: '최소홀크기',  key: 'minHole' },
  { label: '골드핑거',    key: 'goldfingers' },
  { label: '파일 개수',   key: 'diffDesign' },
  { label: 'Via가공',     key: 'viaProcess' },
  { label: '임피던스제어', key: 'impedence' },
  { label: 'E-TEST',      key: 'etest' },
  { label: '패널',        key: 'panel' },
  { label: '반홀가공',    key: 'halfHole' },
  { label: '보광판',      key: 'stiffener' },
  { label: '3M Tape',     key: 'tape3m' },
  { label: '프레임제작',  key: 'framework' },
  { label: '스텐실제작',  key: 'stencilSide' },
  { label: '스텐실두께',  key: 'stThickness' },
  { label: '스텐실크기',  key: 'size' },
  { label: '기준점표시',  key: 'fiducial' },
  { label: '전해연마',    key: 'electrop' },
  { label: '자삽바',      key: 'edgerail' },
  { label: '원산지',      key: 'placeOfOrigin' },
  { label: '커팅',        key: 'cutting' },
  { label: '요청사항',    key: 'itBasic', colspan: 4 },
]

const rowValue = (row: SpecRow, d: PcbCartDetail): string => {
  if (row.composite) return row.composite(d)
  if (row.key) return String(d[row.key] ?? '')
  return ''
}

const isRowVisible = (row: SpecRow, d: PcbCartDetail): boolean => {
  if (row.showWhen) return row.showWhen(d)
  if (row.key) {
    const v = d[row.key]
    return v != null && v !== ''
  }
  return false
}

const visibleSpecRows = computed(() => {
  const d = detail.value
  if (!d) return []
  return SPEC_ROWS.filter(r => isRowVisible(r, d))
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
      <h1 class="text-base font-bold text-gray-900 dark:text-white">PCB 검토 상세</h1>
      <span v-if="orderNumber" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
        견적번호 {{ orderNumber }}
      </span>
      <span v-if="detail?.ctStatus" class="rounded-md bg-indigo-50 px-2 py-0.5 text-xs text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
        {{ detail.ctStatus }}
      </span>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>
    <div v-else-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
      {{ error }}
    </div>

    <template v-else-if="detail">
      <!-- 견적일자 -->
      <div class="mb-4 text-sm text-gray-600 dark:text-gray-300">
        견적일자 : <span class="text-gray-900 dark:text-white">{{ writeDate || '-' }}</span>
      </div>

      <!-- 주문자/발신자 2열 -->
      <div class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">주문자</h2>
          <dl class="space-y-1.5 text-sm">
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">회사명</dt><dd class="text-gray-900 dark:text-gray-100">{{ companyName || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">부서</dt><dd class="text-gray-900 dark:text-gray-100">-</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">이름</dt><dd class="text-gray-900 dark:text-gray-100">{{ memberName || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">연락처</dt><dd class="text-gray-900 dark:text-gray-100">{{ memberTel || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">E-mail</dt><dd class="text-gray-900 dark:text-gray-100">{{ memberMail || '-' }}</dd></div>
          </dl>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">발신</h2>
          <dl class="space-y-1.5 text-sm">
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">발신</dt><dd class="text-gray-900 dark:text-gray-100">(주)샘플피씨비 대표 오혜영</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">주소</dt><dd class="text-gray-900 dark:text-gray-100">경기도 광명시 하안로 60 광명SK테크노파크 A-1303,1407</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">연락처</dt><dd class="text-gray-900 dark:text-gray-100">010-5280-4490</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">담당자</dt><dd class="text-gray-900 dark:text-gray-100">오혜영 대표</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">E-mail</dt><dd class="text-gray-900 dark:text-gray-100">info@samplepcb.co.kr</dd></div>
          </dl>
        </div>
      </div>

      <!-- 파일명 -->
      <div class="mb-4 text-sm text-gray-600 dark:text-gray-300">
        파일명 : <span class="text-gray-900 dark:text-white">{{ fileName || '-' }}</span>
      </div>

      <!-- PCB 스펙 표 -->
      <div class="mb-4 overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
            <tr>
              <th class="px-3 py-2 font-medium text-center w-12">No</th>
              <th class="px-3 py-2 font-medium text-left">항목 및 규격</th>
              <th class="px-3 py-2 font-medium text-right w-32">단가</th>
              <th class="px-3 py-2 font-medium text-center w-40">수량</th>
              <th class="px-3 py-2 font-medium text-right w-32">합계</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr v-if="visibleSpecRows.length === 0">
              <td colspan="5" class="px-3 py-8 text-center text-gray-400">표시할 스펙이 없습니다.</td>
            </tr>
            <template v-else>
              <tr
                v-for="(row, idx) in visibleSpecRows"
                :key="row.label"
                class="hover:bg-gray-50 dark:hover:bg-gray-800/50"
              >
                <td class="px-3 py-2 text-center text-gray-500 dark:text-gray-400">{{ idx + 1 }}</td>
                <td :colspan="row.colspan ?? 1" class="px-3 py-2 text-gray-900 dark:text-gray-100">
                  <span class="text-gray-500 dark:text-gray-400">{{ row.label }} :</span>
                  <span class="ml-2">{{ rowValue(row, detail) }}</span>
                </td>
                <template v-if="!row.colspan">
                  <td class="px-3 py-2 text-right text-gray-700 dark:text-gray-300">
                    <!-- 단가: PHP는 비워둠 -->
                  </td>
                  <td class="px-3 py-2 text-center text-gray-700 dark:text-gray-300">
                    <!-- 수량: 첫 행(PCB구분)에만 표시 -->
                    <span v-if="idx === 0">{{ qtyDisplay }}</span>
                  </td>
                  <td class="px-3 py-2 text-right text-gray-900 dark:text-white">
                    <!-- 합계: 첫 행(PCB구분)에만 표시 -->
                    <span v-if="idx === 0 && detail.priceSummary">{{ formatPrice(detail.priceSummary.sellPrice) }}</span>
                  </td>
                </template>
              </tr>
            </template>
          </tbody>
        </table>
      </div>

      <!-- 합계 표 -->
      <div class="mb-4 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700">
        <table class="w-full text-sm">
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr>
              <td class="bg-gray-50 px-4 py-2.5 text-gray-600 dark:bg-gray-800 dark:text-gray-400">공급가합계</td>
              <td class="px-4 py-2.5 text-right text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.sellPrice) }} 원</td>
            </tr>
            <tr>
              <td class="bg-gray-50 px-4 py-2.5 text-gray-600 dark:bg-gray-800 dark:text-gray-400">부가가치세 (10%)</td>
              <td class="px-4 py-2.5 text-right text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.vatPrice) }} 원</td>
            </tr>
            <tr>
              <td class="bg-gray-50 px-4 py-2.5 text-gray-600 dark:bg-gray-800 dark:text-gray-400">배송비</td>
              <td class="px-4 py-2.5 text-right text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.sendCost) }} 원</td>
            </tr>
            <tr class="bg-gray-50 dark:bg-gray-800">
              <td class="px-4 py-3 font-bold text-gray-900 dark:text-white">총합계</td>
              <td class="px-4 py-3 text-right text-lg font-bold text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.totalPrice) }} 원</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 결제·배송 정보 -->
      <div class="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
        <div>결제계좌 : <span class="text-gray-900 dark:text-white">568-040438-04-017 (기업은행)</span> &nbsp;&nbsp; 예금주 : <span class="text-gray-900 dark:text-white">(주)샘플피씨비</span></div>
        <div v-if="detail.eta" class="mt-2">예상 배송일 : <span class="text-gray-900 dark:text-white">{{ detail.eta }}</span></div>
      </div>
    </template>
  </div>
</template>
