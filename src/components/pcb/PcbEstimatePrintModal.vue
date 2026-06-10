<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import moment from 'moment'
import { authFetch } from '../../services/fetchService'
import type { PcbCartDetail } from '../../types/pcbCart'
import { SPEC_ROWS, rowValue, isRowVisible, resolveCompanyName, resolveFileName } from '../../types/pcbCart'

const props = defineProps<{
  isOpen: boolean
  itId: string
}>()

const emit = defineEmits<{ close: [] }>()

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL

const loading = ref(false)
const detail = ref<PcbCartDetail | null>(null)

watch(() => props.isOpen, async (open) => {
  if (!open || !props.itId) return
  loading.value = true
  detail.value = null
  try {
    const res = await authFetch(`${searchServerUrl}/api/g5ShopCarts/byItId/${encodeURIComponent(props.itId)}`)
    const json: { result: boolean; data: PcbCartDetail | null } = await res.json()
    if (json.result && json.data) detail.value = json.data
  } catch (e) {
    console.error('Failed to fetch PCB cart detail:', e)
  } finally {
    loading.value = false
  }
})

const companyName = computed(() => detail.value ? resolveCompanyName(detail.value) : '')
const memberName = computed(() => detail.value?.itMemberName || detail.value?.name || '')
const memberTel = computed(() => detail.value?.itMemberTel || detail.value?.phone || '')
const memberMail = computed(() => detail.value?.itMemberMail || detail.value?.email || '')
const fileName = computed(() => resolveFileName(detail.value?.file))
const orderNumber = computed(() => detail.value ? 'Q' + detail.value.itId : '')
const writeDate = computed(() =>
  detail.value?.writeDate ? moment(detail.value.writeDate).format('YYYY-MM-DD') : ''
)

const formatPrice = (price: number | undefined | null) => (price ?? 0).toLocaleString('ko-KR')

const qtyDisplay = computed(() => {
  const d = detail.value
  if (!d) return ''
  if (d.mqty) return `${d.mqty}/${d.qty || ''}`
  return d.qty || ''
})

const visibleSpecRows = computed(() => {
  const d = detail.value
  if (!d) return []
  return SPEC_ROWS.filter(r => isRowVisible(r, d))
})

const handlePrint = () => {
  window.print()
}
</script>

<template>
  <div
    v-if="isOpen"
    class="pcb-estimate-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-8"
    style="background: rgba(0, 0, 0, 0.6)"
    @click.self="emit('close')"
  >
    <div class="pcb-estimate-modal bg-white rounded-xl shadow-2xl w-full" style="max-width: 800px">
      <!-- 모달 헤더 (인쇄 시 숨김) -->
      <div class="pcb-estimate-header flex items-center justify-between px-6 py-3 border-b border-gray-200">
        <span class="text-sm font-semibold text-gray-900">PCB 견적서 미리보기</span>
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

      <div
        v-else-if="detail"
        class="pcb-estimate-body text-gray-900"
        style="padding: 15mm; font-family: 'Malgun Gothic', '맑은 고딕', sans-serif; font-size: 11px; line-height: 1.5"
      >
        <!-- 제목 -->
        <h1 class="text-center font-bold tracking-widest" style="font-size: 20px; margin-bottom: 4px">견 적 서</h1>
        <div class="flex justify-between text-gray-500" style="font-size: 10px; margin-bottom: 14px">
          <span>견적번호 : {{ orderNumber }}</span>
          <span>견적일자 : {{ writeDate || '-' }}</span>
        </div>

        <!-- 수신/발신 -->
        <div class="grid gap-3" style="grid-template-columns: 1fr 1fr; margin-bottom: 14px">
          <div class="border border-gray-300 rounded-md" style="padding: 10px">
            <div class="font-bold text-gray-500 tracking-wider border-b border-gray-200" style="font-size: 10px; padding-bottom: 4px; margin-bottom: 6px">수 신</div>
            <table class="w-full" style="font-size: 10px">
              <tbody>
                <tr><td class="text-gray-500 py-px" style="width: 56px">회사명</td><td class="font-medium">{{ companyName || '-' }}</td></tr>
                <tr><td class="text-gray-500 py-px">부서</td><td>-</td></tr>
                <tr><td class="text-gray-500 py-px">이름</td><td>{{ memberName || '-' }}</td></tr>
                <tr><td class="text-gray-500 py-px">연락처</td><td>{{ memberTel || '-' }}</td></tr>
                <tr><td class="text-gray-500 py-px">이메일</td><td>{{ memberMail || '-' }}</td></tr>
              </tbody>
            </table>
          </div>
          <div class="border border-gray-300 rounded-md" style="padding: 10px">
            <div class="font-bold text-gray-500 tracking-wider border-b border-gray-200" style="font-size: 10px; padding-bottom: 4px; margin-bottom: 6px">발 신</div>
            <table class="w-full" style="font-size: 10px">
              <tbody>
                <tr><td class="text-gray-500 py-px" style="width: 56px">회사명</td><td class="font-medium">(주)샘플피씨비</td></tr>
                <tr><td class="text-gray-500 py-px">대표</td><td>오혜영</td></tr>
                <tr><td class="text-gray-500 py-px" style="vertical-align: top">주소</td><td>경기도 광명시 하안로 60<br/>광명SK테크노파크 A-1303,1407</td></tr>
                <tr><td class="text-gray-500 py-px">연락처</td><td>010-5280-4490</td></tr>
                <tr><td class="text-gray-500 py-px">담당자</td><td>오혜영 대표</td></tr>
                <tr><td class="text-gray-500 py-px">이메일</td><td>info@samplepcb.co.kr</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 파일명 -->
        <div class="text-gray-600" style="font-size: 10px; margin-bottom: 6px">
          파일명 : <span class="text-gray-900">{{ fileName || '-' }}</span>
        </div>

        <!-- PCB 스펙 표 -->
        <table class="w-full border-collapse" style="font-size: 10px; table-layout: fixed; margin-bottom: 14px">
          <colgroup>
            <col style="width: 32px" />
            <col />
            <col style="width: 80px" />
            <col style="width: 80px" />
            <col style="width: 90px" />
          </colgroup>
          <thead>
            <tr class="bg-gray-100">
              <th class="border border-gray-300 text-center" style="padding: 4px 6px">No</th>
              <th class="border border-gray-300 text-left" style="padding: 4px 6px">항목 및 규격</th>
              <th class="border border-gray-300 text-right" style="padding: 4px 6px">단가</th>
              <th class="border border-gray-300 text-center" style="padding: 4px 6px">수량</th>
              <th class="border border-gray-300 text-right" style="padding: 4px 6px">합계</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, idx) in visibleSpecRows" :key="row.label">
              <td class="border border-gray-300 text-center text-gray-500" style="padding: 3px 6px; vertical-align: top">{{ idx + 1 }}</td>
              <td :colspan="row.colspan ?? 1" class="border border-gray-300" style="padding: 3px 6px; vertical-align: top">
                <div style="display: flex; gap: 6px">
                  <span class="text-gray-500" style="flex-shrink: 0">{{ row.label }} :</span>
                  <span style="white-space: pre-wrap; word-break: break-word">{{ rowValue(row, detail) }}</span>
                </div>
              </td>
              <template v-if="!row.colspan">
                <td class="border border-gray-300 text-right" style="padding: 3px 6px">
                  <!-- 단가 비움 (PHP 원본 동치) -->
                </td>
                <td class="border border-gray-300 text-center" style="padding: 3px 6px">
                  <span v-if="idx === 0">{{ qtyDisplay }}</span>
                </td>
                <td class="border border-gray-300 text-right tabular-nums font-medium" style="padding: 3px 6px">
                  <span v-if="idx === 0 && detail.priceSummary">{{ formatPrice(detail.priceSummary.sellPrice) }}</span>
                </td>
              </template>
            </tr>
          </tbody>
        </table>

        <!-- 금액 요약 -->
        <div class="flex justify-end" style="margin-bottom: 14px">
          <table class="border-collapse" style="width: 280px; font-size: 10px">
            <tbody>
              <tr>
                <td class="text-gray-500" style="padding: 2px 12px 2px 0">공급가합계</td>
                <td class="text-right tabular-nums" style="padding: 2px 0">{{ formatPrice(detail.priceSummary?.sellPrice) }} 원</td>
              </tr>
              <tr>
                <td class="text-gray-500" style="padding: 2px 12px 2px 0">부가가치세(10%)</td>
                <td class="text-right tabular-nums" style="padding: 2px 0">{{ formatPrice(detail.priceSummary?.vatPrice) }} 원</td>
              </tr>
              <tr>
                <td class="text-gray-500" style="padding: 2px 12px 2px 0">배송비</td>
                <td class="text-right tabular-nums" style="padding: 2px 0">{{ formatPrice(detail.priceSummary?.sendCost) }} 원</td>
              </tr>
              <tr class="border-t-2 border-gray-800">
                <td class="font-bold" style="padding: 4px 12px 4px 0; font-size: 12px">총합계</td>
                <td class="text-right tabular-nums font-bold" style="padding: 4px 0; font-size: 12px">{{ formatPrice(detail.priceSummary?.totalPrice) }} 원</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 결제계좌·예상 배송일 -->
        <div class="text-gray-700" style="font-size: 10px">
          <div>결제계좌 : <span class="text-gray-900">568-040438-04-017 (기업은행)</span> &nbsp;&nbsp; 예금주 : <span class="text-gray-900">(주)샘플피씨비</span></div>
          <div v-if="detail.eta" style="margin-top: 4px">예상 배송일 : <span class="text-gray-900">{{ detail.eta }}</span></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
@media print {
  body * {
    visibility: hidden;
  }

  .pcb-estimate-body,
  .pcb-estimate-body * {
    visibility: visible !important;
  }

  .pcb-estimate-overlay {
    position: static !important;
    overflow: visible !important;
    padding: 0 !important;
    background: none !important;
  }
  .pcb-estimate-modal {
    max-width: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }

  .pcb-estimate-header {
    display: none !important;
  }

  .pcb-estimate-body {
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
