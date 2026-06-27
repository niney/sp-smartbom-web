<script setup lang="ts">
// Mouser 발주 미리보기 → 실주문 확정 모달.
// 발주서(POD) 단위로 /external/preview 로 미리보기(합계·부분배송·실시간가격) 후, "실제 주문 확정"으로 /external/submit.
import { ref, watch } from 'vue'
import { externalOrderPreview, externalOrderSubmit, extractOrderNo } from '../../services/purchaseOrderService'
import type { MouserOrder } from '../../services/purchaseOrderService'

interface Props {
  isOpen: boolean
  podId: number | null
  partnerName?: string
}
const props = defineProps<Props>()
const emit = defineEmits<{
  close: []
  submitted: [orderNo: string]
}>()

const loading = ref(false)
const submitting = ref(false)
const errorMsg = ref<string | null>(null)
const order = ref<MouserOrder | null>(null)

watch(
  () => props.isOpen,
  async (open) => {
    if (open && props.podId != null) {
      await loadPreview()
    } else {
      order.value = null
      errorMsg.value = null
    }
  },
)

async function loadPreview() {
  if (props.podId == null) return
  loading.value = true
  errorMsg.value = null
  order.value = null
  try {
    const res = await externalOrderPreview(props.podId)
    if (res.result && res.data?.Order) {
      order.value = res.data.Order
      const errs = order.value.Errors
      if (Array.isArray(errs) && errs.length) {
        errorMsg.value = errs.map((e) => e.Message).filter(Boolean).join(', ')
      }
    } else {
      errorMsg.value = res.message || '미리보기를 불러오지 못했습니다.'
    }
  } catch (e) {
    errorMsg.value = (e as Error)?.message || '미리보기 호출 실패'
  } finally {
    loading.value = false
  }
}

async function handleSubmit() {
  if (props.podId == null || submitting.value) return
  if (!window.confirm('실제로 Mouser에 주문합니다. 진행할까요?\n(주문 후 취소는 출고 전 고객센터로만 가능합니다)')) return
  submitting.value = true
  errorMsg.value = null
  try {
    const res = await externalOrderSubmit(props.podId)
    if (res.result && res.data?.Order) {
      emit('submitted', extractOrderNo(res.data.Order))
    } else {
      errorMsg.value = res.message || '주문에 실패했습니다.'
    }
  } catch (e) {
    errorMsg.value = (e as Error)?.message || '주문 호출 실패'
  } finally {
    submitting.value = false
  }
}

function fmt(n: unknown): string {
  return typeof n === 'number' ? n.toLocaleString() : String(n ?? '-')
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
    @click.self="emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-gray-100"
      style="width: 760px; max-width: 92vw; max-height: 84vh"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h3 class="text-lg font-semibold">
          Mouser 주문 미리보기
          <span v-if="partnerName" class="text-sm text-gray-500 ml-2">{{ partnerName }}</span>
        </h3>
        <button class="text-2xl leading-none text-gray-400 hover:text-gray-600" @click="emit('close')">×</button>
      </div>

      <!-- 본체 -->
      <div class="flex-1 overflow-auto px-5 py-4">
        <div v-if="loading" class="py-10 text-center text-gray-500">미리보기 불러오는 중…</div>

        <template v-else-if="order">
          <table class="w-full text-sm mb-3">
            <thead>
              <tr class="text-left text-gray-500 border-b border-gray-200 dark:border-gray-700">
                <th class="py-1">부품번호</th>
                <th>수량</th>
                <th>재고</th>
                <th class="text-right">단가</th>
                <th class="text-right">금액</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(l, i) in order.OrderLines || []"
                :key="i"
                class="border-b border-gray-100 dark:border-gray-800"
              >
                <td class="py-1">{{ l.MouserPartNumber }}</td>
                <td>{{ l.Quantity }}</td>
                <td>{{ l.MouserATS }}</td>
                <td class="text-right">{{ fmt(l.UnitPrice) }}</td>
                <td class="text-right">{{ fmt(l.ExtendedPrice) }}</td>
                <td class="pl-4">
                  <span
                    v-if="(l.MouserATS ?? 0) < (l.Quantity ?? 0)"
                    class="text-amber-600 text-xs whitespace-nowrap"
                    >백오더(부분배송)</span
                  >
                </td>
              </tr>
            </tbody>
          </table>

          <div class="text-right text-base font-semibold mb-2">
            합계: {{ fmt(order.OrderTotal) }} {{ order.CurrencyCode }}
          </div>
          <div class="text-xs text-gray-500 space-y-0.5">
            <div>배송(재고분): {{ order.ShippingMethod?.PrimaryMethod || '-' }}</div>
            <div v-if="order.ShippingMethod?.SecondaryCode">
              배송(백오더분): {{ order.ShippingMethod?.SecondaryMethod }}
            </div>
            <div>결제: {{ order.PaymentMethod?.Name || '-' }}</div>
          </div>

          <div v-if="errorMsg" class="mt-3 text-sm text-red-600">⚠ {{ errorMsg }}</div>
        </template>

        <div v-else-if="errorMsg" class="py-10 text-center text-red-600">{{ errorMsg }}</div>
      </div>

      <!-- 푸터 -->
      <div class="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <button class="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600" @click="emit('close')">
          취소
        </button>
        <button
          class="px-4 py-2 rounded-lg bg-red-600 text-white disabled:opacity-50"
          :disabled="!order || loading || submitting || !!errorMsg"
          @click="handleSubmit"
        >
          {{ submitting ? '주문 중…' : '실제 주문 확정' }}
        </button>
      </div>
    </div>
  </div>
</template>
