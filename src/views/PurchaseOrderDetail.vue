<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'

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
  externalOrderNo: string | null
  externalOrderStatus: string | null
  items: OrderItem[]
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

const getOrderQty = (item: OrderItem): number => {
  if (!item.orderSelectedPrice) return item.qty
  const sp = typeof item.orderSelectedPrice === 'string' ? JSON.parse(item.orderSelectedPrice) : item.orderSelectedPrice
  return sp?.qty ?? item.qty
}

const orderedItems = (items: OrderItem[]) => (items || []).filter(i => i.orderItemId != null)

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
      <h1 class="text-base font-bold text-gray-900 dark:text-white">발주 상세</h1>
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
          class="px-3 py-1.5 text-xs font-medium transition-colors bg-indigo-500 text-white"
        >
          상세
        </router-link>
        <router-link
          :to="{ name: 'PurchaseOrderComparison', params: { itId } }"
          class="px-3 py-1.5 text-xs font-medium transition-colors border-l border-gray-200 dark:border-gray-600 bg-transparent text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-700"
        >
          비교
        </router-link>
      </div>
    </div>

    <!-- 로딩 -->
    <div v-if="loading" class="py-12 text-center text-gray-400">불러오는 중...</div>

    <!-- 빈 데이터 -->
    <div v-else-if="orders.length === 0" class="py-12 text-center text-gray-400">발주 내역이 없습니다.</div>

    <!-- 협력사별 발주서 카드 -->
    <div v-else class="space-y-6">
      <div
        v-for="order in orders"
        :key="order.id"
        class="rounded-xl border border-gray-200 bg-white overflow-hidden dark:border-gray-700 dark:bg-gray-900"
      >
        <!-- 카드 헤더 -->
        <div class="flex items-center gap-4 px-5 py-4 border-b border-gray-100 bg-gray-50/50 dark:border-gray-700 dark:bg-gray-800/50">
          <div class="flex items-center gap-2 min-w-0">
            <svg class="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
            </svg>
            <span class="font-semibold text-gray-900 truncate dark:text-white">{{ order.partnerName || '-' }}</span>
          </div>
          <span
            class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium shrink-0"
            :class="statusStyle(order.status)"
          >
            {{ order.status || '-' }}
          </span>
          <div class="flex items-center gap-4 ml-auto text-sm shrink-0">
            <div class="text-gray-500 dark:text-gray-400">
              <span class="text-gray-400 dark:text-gray-500">금액</span>
              <span class="ml-1.5 font-semibold text-gray-900 dark:text-white">{{ formatPrice(order.orderPrice) }}</span>
            </div>
            <div class="text-gray-500 dark:text-gray-400">
              <span class="text-gray-400 dark:text-gray-500">납기</span>
              <span class="ml-1.5">{{ formatDate(order.deliveryDate) }}</span>
            </div>
            <div class="text-gray-500 dark:text-gray-400">
              <span class="text-gray-400 dark:text-gray-500">발주일</span>
              <span class="ml-1.5">{{ formatDate(order.writeDate) }}</span>
            </div>
            <div v-if="order.externalOrderNo" class="text-gray-500 dark:text-gray-400">
              <span class="text-gray-400 dark:text-gray-500">외부 공급사 주문</span>
              <span class="ml-1.5 font-semibold text-emerald-600 dark:text-emerald-400">{{ order.externalOrderNo }}</span>
              <span v-if="order.externalOrderStatus" class="ml-1 text-xs text-gray-400">({{ order.externalOrderStatus }})</span>
            </div>
          </div>
        </div>

        <!-- 메모 -->
        <div v-if="order.memo" class="px-5 py-2.5 border-b border-gray-100 text-sm text-gray-600 bg-amber-50/30 dark:border-gray-700 dark:text-gray-400 dark:bg-amber-500/5">
          <span class="text-gray-400 dark:text-gray-500 mr-1.5">메모</span>{{ order.memo }}
        </div>

        <!-- 항목 테이블 -->
        <table class="w-full text-sm text-left">
          <thead class="text-xs text-gray-500 border-b border-gray-100 dark:text-gray-400 dark:border-gray-700">
            <tr>
              <th class="px-5 py-2.5 font-medium">부품명</th>
              <th class="px-3 py-2.5 font-medium">설명</th>
              <th class="px-3 py-2.5 font-medium">제조사</th>
              <th class="px-3 py-2.5 font-medium text-center w-16">수량</th>
              <th class="px-3 py-2.5 font-medium text-right w-24">발주 단가</th>
              <th class="px-3 py-2.5 font-medium w-24">상태</th>
              <th class="px-3 py-2.5 font-medium w-28">납기일</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="orderedItems(order.items).length === 0">
              <td colspan="7" class="px-5 py-6 text-center text-gray-400">항목 없음</td>
            </tr>
            <tr
              v-else
              v-for="item in orderedItems(order.items)"
              :key="item.estimateItemId"
              class="border-b border-gray-50 last:border-0 hover:bg-gray-50/50 dark:border-gray-800 dark:hover:bg-gray-800/30"
            >
              <td class="px-5 py-2.5 font-medium text-gray-900 dark:text-white">{{ item.partName || '-' }}</td>
              <td class="px-3 py-2.5 text-gray-600 dark:text-gray-400">{{ item.description || '-' }}</td>
              <td class="px-3 py-2.5 text-gray-600 dark:text-gray-400">{{ item.manufacturerName || '-' }}</td>
              <td class="px-3 py-2.5 text-center text-gray-700 dark:text-gray-300">{{ getOrderQty(item) }}</td>
              <td class="px-3 py-2.5 text-right text-gray-900 dark:text-white">{{ formatPrice(getOrderUnitPrice(item)) }}</td>
              <td class="px-3 py-2.5">
                <span
                  v-if="item.orderStatus"
                  class="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="statusStyle(item.orderStatus)"
                >
                  {{ item.orderStatus }}
                </span>
                <span v-else class="text-gray-400">-</span>
              </td>
              <td class="px-3 py-2.5 text-gray-500 dark:text-gray-400">{{ formatDate(item.orderDeliveryDate) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
