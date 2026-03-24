<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import type { SpEstimateDetailDTO, SpEstimateItemDTO, CCResult } from '../../types/bom'
import { getSalePrice, formatPrice } from '../../services/priceService'
import { authFetch } from '../../services/fetchService'
import moment from 'moment'

const props = defineProps<{
  isOpen: boolean
  itId: string
}>()

const emit = defineEmits<{ close: [] }>()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const loading = ref(false)
const estimate = ref<SpEstimateDetailDTO | null>(null)
const configSendCostLimit = ref(0)
const configSendCost = ref(0)

const fetchConfig = async (key: string): Promise<string> => {
  try {
    const res = await fetch(`${samplepcbUrl}/api/config.php?key=${key}`)
    const json = await res.json()
    return json.result ? json.data : ''
  } catch {
    return ''
  }
}

watch(() => props.isOpen, async (open) => {
  if (!open || !props.itId) return
  loading.value = true
  try {
    const [estimateRes, limitVal, costVal] = await Promise.all([
      authFetch(`${searchServerUrl}/api/spEstimates/byItId/${props.itId}`),
      fetchConfig('de_send_cost_limit'),
      fetchConfig('de_send_cost_list'),
    ])
    const json: CCResult<SpEstimateDetailDTO> = await estimateRes.json()
    if (json.result) {
      estimate.value = json.data
    }
    configSendCostLimit.value = Number(limitVal) || 0
    configSendCost.value = Number(costVal) || 0
  } catch (e) {
    console.error('Failed to fetch estimate:', e)
  } finally {
    loading.value = false
  }
})

const checkedItems = computed(() => {
  if (!estimate.value) return []
  return estimate.value.items.filter(item => {
    const meta = typeof item.analysisMeta === 'string' ? JSON.parse(item.analysisMeta) : item.analysisMeta
    return meta.isPcb && !meta.deleted && meta.checked !== false
  })
})

const getImageUrl = (item: SpEstimateItemDTO): string | null => {
  const meta = typeof item.analysisMeta === 'string' ? JSON.parse(item.analysisMeta) : item.analysisMeta
  const parts = meta.parts
  if (!parts) return null
  if (parts.serviceType === 'samplepcb' && (parts.size === 'AXIAL' || parts.size === 'DIP')) {
    return `${samplepcbUrl}/img/pcb/${parts.size.toLowerCase()}.jpg`
  }
  return parts.photoUrl || null
}

const getPartName = (item: SpEstimateItemDTO): string => {
  const meta = typeof item.analysisMeta === 'string' ? JSON.parse(item.analysisMeta) : item.analysisMeta
  return meta.parts?.partName || meta.partNumber || '-'
}

const getSelectedPrice = (item: SpEstimateItemDTO) => {
  if (!item.selectedPrice) return null
  return typeof item.selectedPrice === 'string' ? JSON.parse(item.selectedPrice) : item.selectedPrice
}

const supplyTotal = computed(() => {
  return Math.round(checkedItems.value.reduce((sum, item) => {
    const sale = getSalePrice(item, estimate.value?.globalMarginRate)
    const sp = getSelectedPrice(item)
    const qty = sp?.qty || 0
    return sum + sale * qty
  }, 0))
})

const shippingFee = computed(() => estimate.value?.shippingFee ?? 0)
const managementFee = computed(() => estimate.value?.managementFee ?? 0)
const supplySubtotal = computed(() => supplyTotal.value + shippingFee.value + managementFee.value)
const vat = computed(() => Math.round(supplySubtotal.value * 0.1))
const deliveryFee = computed(() => {
  if (configSendCostLimit.value > 0 && supplySubtotal.value >= configSendCostLimit.value) return 0
  return configSendCost.value
})
const grandTotal = computed(() => supplySubtotal.value + vat.value + deliveryFee.value)

const handlePrint = () => {
  window.print()
}
</script>

<template>
  <div
    v-if="isOpen"
    class="estimate-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-8"
    style="background: rgba(0, 0, 0, 0.6)"
    @click.self="emit('close')"
  >
    <div class="estimate-modal bg-white rounded-xl shadow-2xl w-full" style="max-width: 800px">
      <!-- 모달 헤더 (인쇄 시 숨김) -->
      <div class="estimate-header flex items-center justify-between px-6 py-3 border-b border-gray-200">
        <span class="text-sm font-semibold text-gray-900">견적서 미리보기</span>
        <div class="flex items-center gap-2">
          <button
            @click="handlePrint"
            class="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 cursor-pointer"
          >
            인쇄
          </button>
          <button
            @click="emit('close')"
            class="rounded-lg p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 cursor-pointer"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <!-- 견적서 본문 -->
      <div v-if="loading" class="py-20 text-center text-gray-400">불러오는 중...</div>

      <div v-else-if="estimate" class="estimate-body text-gray-900" style="padding: 15mm; font-family: 'Malgun Gothic', '맑은 고딕', sans-serif; font-size: 11px; line-height: 1.4">

        <!-- 제목 -->
        <h1 class="text-center text-xl font-bold tracking-widest mb-0.5">견 적 서</h1>
        <div class="text-right text-gray-500 mb-4" style="font-size: 10px">
          견적일자: {{ estimate.writeDate ? moment(estimate.writeDate).format('YYYY-MM-DD') : '-' }}
        </div>

        <!-- 수신 / 발신 -->
        <div class="grid grid-cols-2 gap-4 mb-5">
          <!-- 수신 -->
          <div class="border border-gray-300 rounded-md p-3">
            <div class="font-bold text-gray-500 tracking-wider mb-2 border-b border-gray-200 pb-1" style="font-size: 10px">수 신</div>
            <table class="w-full" style="font-size: 10px">
              <tbody>
                <tr><td class="text-gray-500 w-14 py-px">회사명</td><td class="font-medium">{{ estimate.mbName || '-' }}</td></tr>
                <tr><td class="text-gray-500 py-px">부서</td><td>-</td></tr>
                <tr><td class="text-gray-500 py-px">이름</td><td>{{ estimate.mbName || '-' }}</td></tr>
                <tr><td class="text-gray-500 py-px">연락처</td><td>{{ estimate.mbHp || estimate.mbTel || '-' }}</td></tr>
                <tr><td class="text-gray-500 py-px">이메일</td><td>{{ estimate.mbEmail || '-' }}</td></tr>
                <tr><td class="py-px" colspan="2">&nbsp;</td></tr>
                <tr><td class="py-px" colspan="2">&nbsp;</td></tr>
              </tbody>
            </table>
          </div>
          <!-- 발신 -->
          <div class="border border-gray-300 rounded-md p-3">
            <div class="font-bold text-gray-500 tracking-wider mb-2 border-b border-gray-200 pb-1" style="font-size: 10px">발 신</div>
            <table class="w-full" style="font-size: 10px">
              <tbody>
                <tr><td class="text-gray-500 w-14 py-px">회사명</td><td class="font-medium">(주)샘플피씨비</td></tr>
                <tr><td class="text-gray-500 py-px">대표</td><td>오혜영</td></tr>
                <tr><td class="text-gray-500 py-px align-top">주소</td><td>경기도 광명시 하안로 60<br/>광명SK테크노파크 A-1303,1407</td></tr>
                <tr><td class="text-gray-500 py-px">연락처</td><td>010-1234-5678</td></tr>
                <tr><td class="text-gray-500 py-px">담당자</td><td>오혜영 대표</td></tr>
                <tr><td class="text-gray-500 py-px">이메일</td><td>info@samplepcb.co.kr</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- BOM 아이템 테이블 -->
        <table class="w-full border-collapse mb-4" style="font-size: 10px; table-layout: fixed">
          <colgroup>
            <col style="width: 32px" />
            <col style="width: 54px" />
            <col />
            <col style="width: 62px" />
            <col style="width: 52px" />
            <col style="width: 46px" />
            <col style="width: 66px" />
            <col style="width: 80px" />
          </colgroup>
          <thead>
            <tr class="bg-gray-100">
              <th class="border border-gray-300 px-1.5 py-1 text-center">NO</th>
              <th class="border border-gray-300 px-1.5 py-1 text-center">이미지</th>
              <th class="border border-gray-300 px-1.5 py-1 text-left">모델명</th>
              <th class="border border-gray-300 px-1.5 py-1 text-center">최소<br/>구매수량</th>
              <th class="border border-gray-300 px-1.5 py-1 text-center">구매<br/>수량</th>
              <th class="border border-gray-300 px-1.5 py-1 text-center">재고</th>
              <th class="border border-gray-300 px-1.5 py-1 text-right">단가</th>
              <th class="border border-gray-300 px-1.5 py-1 text-right">합계</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, idx) in checkedItems" :key="item.id || idx" style="height: 34px">
              <td class="border border-gray-300 px-1.5 text-center align-middle">{{ idx + 1 }}</td>
              <td class="border border-gray-300 px-0.5 text-center align-middle">
                <div style="width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center">
                  <img
                    v-if="getImageUrl(item)"
                    :src="getImageUrl(item)!"
                    style="max-width: 28px; max-height: 28px; object-fit: contain"
                    loading="lazy"
                  />
                  <span v-else style="font-size: 9px" class="text-gray-300">-</span>
                </div>
              </td>
              <td class="border border-gray-300 px-1.5 font-medium align-middle">{{ getPartName(item) }}</td>
              <td class="border border-gray-300 px-1.5 text-center align-middle">{{ getSelectedPrice(item)?.moq ?? '-' }}</td>
              <td class="border border-gray-300 px-1.5 text-center align-middle">{{ getSelectedPrice(item)?.qty ?? '-' }}</td>
              <td class="border border-gray-300 px-1.5 text-center align-middle">{{ getSelectedPrice(item)?.stock ?? '-' }}</td>
              <td class="border border-gray-300 px-1.5 text-right tabular-nums align-middle">{{ formatPrice(getSalePrice(item, estimate.globalMarginRate)) }}</td>
              <td class="border border-gray-300 px-1.5 text-right tabular-nums font-medium align-middle">
                {{ formatPrice(Math.round(getSalePrice(item, estimate.globalMarginRate) * (getSelectedPrice(item)?.qty || 0))) }}
              </td>
            </tr>
          </tbody>
        </table>

        <!-- 금액 요약 -->
        <div class="flex justify-end">
          <table class="border-collapse" style="width: 260px; font-size: 10px">
            <tbody>
              <tr>
                <td class="text-gray-500 py-0.5 pr-3">운송료</td>
                <td class="text-right tabular-nums py-0.5">{{ formatPrice(shippingFee) }}원</td>
              </tr>
              <tr>
                <td class="text-gray-500 py-0.5 pr-3">구매대행 관리비</td>
                <td class="text-right tabular-nums py-0.5">{{ formatPrice(managementFee) }}원</td>
              </tr>
              <tr>
                <td class="text-gray-500 py-0.5 pr-3">공급가</td>
                <td class="text-right tabular-nums py-0.5">{{ formatPrice(supplyTotal) }}원</td>
              </tr>
              <tr class="border-t-2 border-gray-800">
                <td class="font-bold py-1 pr-3">공급가 합계</td>
                <td class="text-right tabular-nums font-bold py-1">{{ formatPrice(supplySubtotal) }}원</td>
              </tr>
              <tr>
                <td class="text-gray-500 py-0.5 pr-3">부가가치세(10%)</td>
                <td class="text-right tabular-nums py-0.5">{{ formatPrice(vat) }}원</td>
              </tr>
              <tr>
                <td class="text-gray-500 py-0.5 pr-3">
                  배송비
                  <span v-if="configSendCostLimit > 0" class="text-gray-400" style="font-size: 9px">
                    ({{ formatPrice(configSendCostLimit) }}원 이상 무료)
                  </span>
                </td>
                <td class="text-right tabular-nums py-0.5">{{ formatPrice(deliveryFee) }}원</td>
              </tr>
              <tr class="border-t-2 border-gray-800">
                <td class="font-bold py-1 pr-3" style="font-size: 12px">총합계</td>
                <td class="text-right tabular-nums font-bold py-1" style="font-size: 12px">{{ formatPrice(grandTotal) }}원</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
@media print {
  /* 페이지 외 모든 요소 숨김 */
  body * {
    visibility: hidden;
  }

  /* 견적서 본문만 표시 */
  .estimate-body,
  .estimate-body * {
    visibility: visible !important;
  }

  /* 모달 오버레이/프레임 제거 */
  .estimate-overlay {
    position: static !important;
    overflow: visible !important;
    padding: 0 !important;
    background: none !important;
  }
  .estimate-modal {
    max-width: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }

  /* 모달 헤더 숨김 */
  .estimate-header {
    display: none !important;
  }

  /* 견적서 본문: 인쇄 시 패딩 제거 (@page margin이 여백 담당) */
  .estimate-body {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    padding: 0 !important;
  }

  @page {
    size: A4;
    margin: 15mm;
  }
}
</style>
