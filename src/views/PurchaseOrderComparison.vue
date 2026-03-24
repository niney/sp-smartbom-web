<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'

interface OrderItem {
  estimateItemId: number
  pcbPartDocId: string
  qty: number
  partName: string | null
  description: string | null
  manufacturerName: string | null
  partsPackaging: string | null
  moq: number | null
  price: number | null
  offerName: string | null
  orderItemId: number | null
  orderSelectedPrice: any
  orderStatus: string | null
  orderMemo: string | null
  orderDateCode: string | null
  orderDeliveryDate: string | null
}

interface PartnerOrderDetail {
  estimateDocumentId: number
  itId: string
  itName: string
  estimateStatus: string
  id: number
  mbNo: number
  partnerName: string | null
  status: string | null
  orderPrice: number | null
  memo: string | null
  deliveryDate: string | null
  writeDate: string | null
  items: OrderItem[]
}

interface PartRow {
  estimateItemId: number
  partName: string | null
  description: string | null
  manufacturerName: string | null
  qty: number
  price: number | null
  partners: Map<number, OrderItem>
}

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const itId = route.params.itId as string
const orders = ref<PartnerOrderDetail[]>([])
const loading = ref(false)

const fetchOrders = async () => {
  loading.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPartnerOrders/byItId/${itId}`)
    const json = await res.json()
    if (json.result) {
      orders.value = json.data || []
    }
  } catch (e) {
    console.error('Failed to fetch order detail:', e)
  } finally {
    loading.value = false
  }
}

const itName = () => orders.value[0]?.itName || itId
const estimateStatus = () => orders.value[0]?.estimateStatus || ''

// 부품 행 (estimateItemId 기준으로 병합, 파트너별 발주 정보를 열로)
const partRows = computed<PartRow[]>(() => {
  const rowMap = new Map<number, PartRow>()
  for (const order of orders.value) {
    for (const item of order.items) {
      if (!rowMap.has(item.estimateItemId)) {
        rowMap.set(item.estimateItemId, {
          estimateItemId: item.estimateItemId,
          partName: item.partName,
          description: item.description,
          manufacturerName: item.manufacturerName,
          qty: item.qty,
          price: item.price,
          partners: new Map(),
        })
      }
      rowMap.get(item.estimateItemId)!.partners.set(order.id, item)
    }
  }
  return Array.from(rowMap.values())
})

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatPrice = (price: number | null | undefined) => {
  if (price == null || price === 0) return '-'
  return price.toLocaleString() + '원'
}

const getOrderUnitPrice = (item: OrderItem): number | null => {
  if (!item.orderSelectedPrice) return null
  const sp = typeof item.orderSelectedPrice === 'string' ? JSON.parse(item.orderSelectedPrice) : item.orderSelectedPrice
  return sp?.unitPrice ?? null
}


const statusStyle = (status: string | null) => {
  if (!status) return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
  const s = status.toLowerCase()
  if (s.includes('완료') || s.includes('확정'))
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
  if (s.includes('진행') || s.includes('요청'))
    return 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
  if (s.includes('취소') || s.includes('반려'))
    return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'
  return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
}

onMounted(() => {
  fetchOrders()
})
</script>

<template>
  <div class="p-6">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.push({ name: 'PurchaseOrderHistory' })"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">발주 비교</h1>
      <span class="text-gray-300 dark:text-gray-600">|</span>
      <span class="text-sm text-gray-600 dark:text-gray-400">{{ itName() }}</span>
      <span
        v-if="estimateStatus()"
        class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium"
        :class="statusStyle(estimateStatus())"
      >
        {{ estimateStatus() }}
      </span>

      <!-- 뷰 전환 -->
      <div class="ml-auto inline-flex rounded-lg border border-gray-200 dark:border-gray-600 overflow-hidden">
        <router-link
          :to="{ name: 'PurchaseOrderDetail', params: { itId } }"
          class="px-3 py-1.5 text-xs font-medium transition-colors bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          상세
        </router-link>
        <router-link
          :to="{ name: 'PurchaseOrderComparison', params: { itId } }"
          class="px-3 py-1.5 text-xs font-medium transition-colors border-l border-gray-200 dark:border-gray-600 bg-indigo-500 text-white"
        >
          비교
        </router-link>
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>

    <div v-else-if="orders.length === 0" class="py-12 text-center text-gray-400">발주 내역이 없습니다.</div>

    <!-- 비교 테이블 -->
    <div v-else class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
      <table class="w-full text-sm text-left">
        <thead>
          <!-- 파트너 헤더 행 -->
          <tr class="border-b border-gray-200 dark:border-gray-700">
            <th colspan="4" class="bg-gray-50 dark:bg-gray-800"></th>
            <th
              v-for="order in orders"
              :key="'h-' + order.id"
              :colspan="3"
              class="px-3 py-3 text-center border-l border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800"
            >
              <div class="font-semibold text-gray-900 dark:text-white">{{ order.partnerName || '-' }}</div>
              <div class="flex items-center justify-center gap-2 mt-1">
                <span
                  class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
                  :class="statusStyle(order.status)"
                >{{ order.status || '-' }}</span>
                <span class="text-xs text-gray-500 dark:text-gray-400">{{ formatPrice(order.orderPrice) }}</span>
              </div>
            </th>
          </tr>
          <!-- 컬럼 헤더 행 -->
          <tr class="bg-gray-50/50 border-b border-gray-200 text-xs text-gray-500 dark:bg-gray-800/50 dark:border-gray-700 dark:text-gray-400">
            <th class="px-4 py-2.5 font-medium min-w-40">부품명</th>
            <th class="px-3 py-2.5 font-medium min-w-32">제조사</th>
            <th class="px-3 py-2.5 font-medium text-center w-14">수량</th>
            <th class="px-3 py-2.5 font-medium text-right w-20">견적 단가</th>
            <template v-for="order in orders" :key="'c-' + order.id">
              <th class="px-3 py-2.5 font-medium text-right w-20 border-l border-gray-200 dark:border-gray-700">단가</th>
              <th class="px-3 py-2.5 font-medium w-20">상태</th>
              <th class="px-3 py-2.5 font-medium w-24">납기</th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in partRows"
            :key="row.estimateItemId"
            class="border-b border-gray-100 last:border-0 hover:bg-gray-50/50 dark:border-gray-800 dark:hover:bg-gray-800/30"
          >
            <!-- 부품 정보 (고정) -->
            <td class="px-4 py-2.5">
              <div class="font-medium text-gray-900 dark:text-white">{{ row.partName || '-' }}</div>
              <div v-if="row.description" class="text-xs text-gray-400 dark:text-gray-500 mt-0.5 truncate max-w-60">{{ row.description }}</div>
            </td>
            <td class="px-3 py-2.5 text-gray-600 dark:text-gray-400">{{ row.manufacturerName || '-' }}</td>
            <td class="px-3 py-2.5 text-center text-gray-700 dark:text-gray-300">{{ row.qty }}</td>
            <td class="px-3 py-2.5 text-right text-gray-700 dark:text-gray-300">{{ formatPrice(row.price) }}</td>

            <!-- 파트너별 데이터 -->
            <template v-for="order in orders" :key="'d-' + order.id + '-' + row.estimateItemId">
              <template v-if="row.partners.get(order.id)">
                <td class="px-3 py-2.5 text-right font-medium text-gray-900 border-l border-gray-100 dark:border-gray-800 dark:text-white">
                  {{ formatPrice(getOrderUnitPrice(row.partners.get(order.id)!)) }}
                </td>
                <td class="px-3 py-2.5">
                  <span
                    v-if="row.partners.get(order.id)!.orderStatus"
                    class="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
                    :class="statusStyle(row.partners.get(order.id)!.orderStatus)"
                  >{{ row.partners.get(order.id)!.orderStatus }}</span>
                  <span v-else class="text-gray-400">-</span>
                </td>
                <td class="px-3 py-2.5 text-gray-500 dark:text-gray-400 text-xs">
                  {{ formatDate(row.partners.get(order.id)!.orderDeliveryDate) }}
                </td>
              </template>
              <template v-else>
                <td class="px-3 py-2.5 text-center text-gray-300 border-l border-gray-100 dark:border-gray-800 dark:text-gray-600" colspan="3">-</td>
              </template>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
