<script setup lang="ts">
import { ref } from 'vue'
import type { OrderSummary, MarginSummary } from '../../types/bom'
import { formatPrice } from '../../services/priceService'

const props = withDefaults(defineProps<{
  pcbItemCount: number
  matchedCount: number
  matchedPercent: number
  unmatchedCount: number
  orderSummary: OrderSummary
  totalAmount: number
  finalAmount: number
  orderSaleTotal?: number
  marginSummary?: MarginSummary
  customerInfo: { mbName?: string; mbEmail?: string; mbTel?: string; mbHp?: string }
  hasUnsavedComparison?: boolean
  mode?: 'estimate' | 'purchase'
  matchFilter?: 'all' | 'matched' | 'unmatched'
}>(), {
  mode: 'estimate',
  matchFilter: 'all',
})

const emit = defineEmits<{
  save: []
  'update:shipping-fee': [value: number]
  'update:management-fee': [value: number]
  'update:expected-delivery': [value: string]
  'update:memo': [value: string]
  'update:global-margin-rate': [value: number | undefined]
  'update:set-quantity': [value: number | undefined]
  'update:spare-quantity': [value: number | undefined]
  'update:match-filter': [value: 'all' | 'matched' | 'unmatched']
}>()

const toggleMatchFilter = (target: 'all' | 'matched' | 'unmatched') => {
  emit('update:match-filter', props.matchFilter === target ? 'all' : target)
}

const memoOpen = ref(false)

const getMarginColorClass = (percent: number): string => {
  if (percent < 0) return 'text-red-500'
  if (percent < 10) return 'text-red-400'
  if (percent < 20) return 'text-amber-400'
  return 'text-emerald-400'
}

const handleGlobalMarginInput = (event: Event) => {
  const val = (event.target as HTMLInputElement).value
  emit('update:global-margin-rate', val === '' ? undefined : Number(val))
}

const handleSetQuantityInput = (event: Event) => {
  const val = (event.target as HTMLInputElement).value
  emit('update:set-quantity', val === '' ? undefined : Math.max(1, Math.floor(Number(val))))
}

const handleSpareQuantityInput = (event: Event) => {
  const val = (event.target as HTMLInputElement).value
  emit('update:spare-quantity', val === '' ? undefined : Math.max(0, Math.floor(Number(val))))
}
</script>

<template>
  <div class="rounded-xl border mb-5 bg-white/95 border-gray-200 shadow-sm dark:bg-[#0d1017]/70 dark:border-white/[0.06] dark:shadow-none">
    <!-- 상단: Customer + Analysis + Margin + Estimate -->
    <div :class="mode === 'purchase' ? 'grid grid-cols-[1fr_1fr_2fr] gap-0' : 'grid grid-cols-[1fr_1fr_1fr_2fr] gap-0'">

      <!-- Customer -->
      <div class="p-4 border-r border-gray-200 dark:border-white/[0.06]">
        <div class="flex items-center gap-2 mb-3">
          <div class="w-1.5 h-4 rounded-full bg-violet-500"></div>
          <span class="text-[10px] font-bold tracking-[0.15em] uppercase text-gray-500 dark:text-gray-400">Customer</span>
        </div>
        <div class="space-y-1.5 text-[12px]">
          <div class="flex items-center gap-2">
            <svg class="w-3.5 h-3.5 shrink-0 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0" />
            </svg>
            <span class="font-medium text-gray-700 dark:text-gray-200 truncate">{{ customerInfo.mbName || '-' }}</span>
          </div>
          <div class="flex items-center gap-2">
            <svg class="w-3.5 h-3.5 shrink-0 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
            </svg>
            <span class="text-gray-500 dark:text-gray-400 truncate">{{ customerInfo.mbEmail || '-' }}</span>
          </div>
          <div class="flex items-center gap-2">
            <svg class="w-3.5 h-3.5 shrink-0 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 0 0 6 3.75v16.5a2.25 2.25 0 0 0 2.25 2.25h7.5A2.25 2.25 0 0 0 18 20.25V3.75a2.25 2.25 0 0 0-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3" />
            </svg>
            <span class="text-gray-500 dark:text-gray-400">{{ customerInfo.mbHp || customerInfo.mbTel || '-' }}</span>
          </div>
        </div>
      </div>

      <!-- Analysis -->
      <div class="p-4 border-r border-gray-200 dark:border-white/[0.06]">
        <div class="flex items-center gap-2 mb-3">
          <div class="w-1.5 h-4 rounded-full bg-blue-500"></div>
          <span class="text-[10px] font-bold tracking-[0.15em] uppercase text-gray-500 dark:text-gray-400">Analysis</span>
        </div>
        <div class="flex gap-3">
          <button
            type="button"
            class="flex-1 rounded-lg px-3 py-2 text-center border cursor-pointer transition-all bg-gray-50 border-gray-100 dark:bg-white/[0.03] dark:border-white/[0.04] hover:bg-gray-100 dark:hover:bg-white/[0.06]"
            :class="matchFilter === 'all'
              ? 'ring-2 ring-indigo-400/70 dark:ring-indigo-500/60 border-indigo-200 dark:border-indigo-500/30'
              : ''"
            :title="matchFilter === 'all' ? '전체 표시 중' : '전체 표시'"
            @click="toggleMatchFilter('all')"
          >
            <div class="text-[10px] font-semibold tracking-wider uppercase mb-0.5 text-gray-400 dark:text-gray-500">Total</div>
            <div class="text-lg font-bold tabular-nums text-gray-800 dark:text-gray-100">{{ pcbItemCount }}</div>
          </button>
          <button
            type="button"
            class="flex-1 rounded-lg px-3 py-2 text-center border cursor-pointer transition-all bg-emerald-50/50 border-emerald-100 dark:bg-emerald-500/[0.05] dark:border-emerald-500/10 hover:bg-emerald-50 dark:hover:bg-emerald-500/[0.1]"
            :class="matchFilter === 'matched'
              ? 'ring-2 ring-emerald-400/70 dark:ring-emerald-500/60 border-emerald-300 dark:border-emerald-500/40'
              : ''"
            :title="matchFilter === 'matched' ? '매칭된 항목만 표시 중 (클릭하여 해제)' : '매칭된 항목만 표시'"
            @click="toggleMatchFilter('matched')"
          >
            <div class="text-[10px] font-semibold tracking-wider uppercase mb-0.5 text-gray-400 dark:text-gray-500">Matched</div>
            <div class="flex items-baseline justify-center gap-1">
              <span class="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{{ matchedCount }}</span>
              <span class="text-[11px] tabular-nums text-emerald-500/70 dark:text-emerald-400/60">{{ matchedPercent }}%</span>
            </div>
          </button>
          <button
            type="button"
            class="flex-1 rounded-lg px-3 py-2 text-center border cursor-pointer transition-all bg-rose-50/50 border-rose-100 dark:bg-rose-500/[0.05] dark:border-rose-500/10 hover:bg-rose-50 dark:hover:bg-rose-500/[0.1]"
            :class="matchFilter === 'unmatched'
              ? 'ring-2 ring-rose-400/70 dark:ring-rose-500/60 border-rose-300 dark:border-rose-500/40'
              : ''"
            :title="matchFilter === 'unmatched' ? '미매칭 항목만 표시 중 (클릭하여 해제)' : '미매칭 항목만 표시'"
            @click="toggleMatchFilter('unmatched')"
          >
            <div class="text-[10px] font-semibold tracking-wider uppercase mb-0.5 text-gray-400 dark:text-gray-500">Unmatched</div>
            <div class="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">{{ unmatchedCount }}</div>
          </button>
        </div>
      </div>

      <!-- Margin -->
      <div v-if="mode !== 'purchase'" class="p-4 border-r border-gray-200 dark:border-white/[0.06]">
        <div class="flex items-center gap-2 mb-3">
          <div class="w-1.5 h-4 rounded-full bg-emerald-500"></div>
          <span class="text-[10px] font-bold tracking-[0.15em] uppercase text-gray-500 dark:text-gray-400">Margin</span>
        </div>
        <div class="flex gap-3">
          <div class="flex-1 rounded-lg px-3 py-2 text-center border bg-gray-50 border-gray-100 dark:bg-white/[0.03] dark:border-white/[0.04]">
            <div class="text-[10px] font-semibold tracking-wider uppercase mb-0.5 text-gray-400 dark:text-gray-500">원가</div>
            <div class="text-sm font-bold tabular-nums text-gray-700 dark:text-gray-200">
              {{ formatPrice(marginSummary!.totalCost) }}<span class="text-[10px] font-normal ml-0.5 text-gray-400 dark:text-gray-500">원</span>
            </div>
          </div>
          <div class="flex-1 rounded-lg px-3 py-2 text-center border bg-emerald-50/30 border-emerald-100 dark:bg-emerald-500/[0.04] dark:border-emerald-500/10">
            <div class="text-[10px] font-semibold tracking-wider uppercase mb-0.5 text-gray-400 dark:text-gray-500">마진액</div>
            <div class="text-sm font-bold tabular-nums" :class="marginSummary!.totalMargin >= 0 ? 'text-emerald-400' : 'text-red-400'">
              {{ marginSummary!.totalMargin >= 0 ? '+' : '' }}{{ formatPrice(marginSummary!.totalMargin) }}<span class="text-[10px] font-normal ml-0.5 text-gray-400 dark:text-gray-500">원</span>
            </div>
          </div>
          <div class="flex-1 rounded-lg px-3 py-2 text-center border bg-gray-50 border-gray-100 dark:bg-white/[0.03] dark:border-white/[0.04]">
            <div class="text-[10px] font-semibold tracking-wider uppercase mb-0.5 text-gray-400 dark:text-gray-500">마진율</div>
            <div class="text-sm font-bold tabular-nums" :class="getMarginColorClass(marginSummary!.marginPercent)">
              {{ marginSummary!.marginPercent.toFixed(1) }}%
            </div>
          </div>
        </div>
      </div>

      <!-- Estimate -->
      <div class="p-4">
        <div class="flex items-center gap-2 mb-3">
          <div class="w-1.5 h-4 rounded-full bg-amber-500"></div>
          <span class="text-[10px] font-bold tracking-[0.15em] uppercase text-gray-500 dark:text-gray-400">Estimate</span>
        </div>
        <div class="flex items-start gap-4">
          <!-- 비용 입력 그리드 -->
          <div class="flex-1 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
            <!-- 합계 -->
            <div class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">합계</span>
              <span class="font-semibold tabular-nums text-gray-700 dark:text-gray-200">
                {{ formatPrice(totalAmount) }}<span class="text-[10px] font-normal ml-0.5 text-gray-400 dark:text-gray-500">원</span>
              </span>
            </div>
            <!-- 예상납기 -->
            <div class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">예상납기</span>
              <input
                type="text"
                :value="orderSummary.expectedDelivery"
                class="w-16 px-2 py-0.5 rounded text-right text-[13px] outline-none transition-colors
                  bg-white border border-gray-200 text-cyan-600 focus:border-cyan-400
                  dark:bg-white/[0.06] dark:border-white/10 dark:text-cyan-400 dark:focus:border-cyan-500/50"
                @input="emit('update:expected-delivery', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <!-- 세트수량 -->
            <div v-if="mode !== 'purchase'" class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">세트수량</span>
              <div class="flex items-center gap-1">
                <input
                  type="number"
                  :value="orderSummary.setQuantity ?? ''"
                  placeholder="1"
                  min="1"
                  class="w-16 px-2 py-0.5 rounded text-right text-[13px] tabular-nums outline-none transition-colors
                    bg-white border border-gray-200 text-indigo-600 focus:border-indigo-400
                    dark:bg-white/[0.06] dark:border-white/10 dark:text-indigo-400 dark:focus:border-indigo-500/50
                    [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  @change="handleSetQuantityInput($event)"
                />
                <span class="text-[10px] text-gray-400 dark:text-gray-500">세트</span>
              </div>
            </div>
            <!-- 예비수량 -->
            <div v-if="mode !== 'purchase'" class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">예비수량</span>
              <div class="flex items-center gap-1">
                <input
                  type="number"
                  :value="orderSummary.spareQuantity ?? ''"
                  placeholder="0"
                  min="0"
                  class="w-16 px-2 py-0.5 rounded text-right text-[13px] tabular-nums outline-none transition-colors
                    bg-white border border-gray-200 text-indigo-600 focus:border-indigo-400
                    dark:bg-white/[0.06] dark:border-white/10 dark:text-indigo-400 dark:focus:border-indigo-500/50
                    [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  @change="handleSpareQuantityInput($event)"
                />
                <span class="text-[10px] text-gray-400 dark:text-gray-500">세트</span>
              </div>
            </div>
            <!-- 운송료 -->
            <div v-if="mode !== 'purchase'" class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">운송료</span>
              <div class="flex items-center gap-1">
                <input
                  type="number"
                  :value="orderSummary.shippingFee"
                  min="0"
                  class="w-20 px-2 py-0.5 rounded text-right text-[13px] tabular-nums outline-none transition-colors
                    bg-white border border-gray-200 text-gray-700 focus:border-blue-400
                    dark:bg-white/[0.06] dark:border-white/10 dark:text-gray-200 dark:focus:border-blue-500/50
                    [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  @input="emit('update:shipping-fee', Number(($event.target as HTMLInputElement).value))"
                />
                <span class="text-[10px] text-gray-400 dark:text-gray-500">원</span>
              </div>
            </div>
            <!-- 전체 마진율 -->
            <div v-if="mode !== 'purchase'" class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">전체 마진율</span>
              <div class="flex items-center gap-1">
                <input
                  type="number"
                  :value="orderSummary.globalMarginRate ?? ''"
                  placeholder="—"
                  class="w-16 px-2 py-0.5 rounded text-right text-[13px] tabular-nums outline-none transition-colors
                    bg-white border border-gray-200 text-amber-600 focus:border-amber-400
                    dark:bg-white/[0.06] dark:border-white/10 dark:text-amber-400 dark:focus:border-amber-500/50
                    [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  @input="handleGlobalMarginInput($event)"
                />
                <span class="text-[10px] text-gray-400 dark:text-gray-500">%</span>
              </div>
            </div>
            <!-- 관리비 -->
            <div v-if="mode !== 'purchase'" class="flex justify-between items-center">
              <span class="text-gray-400 dark:text-gray-500">관리비</span>
              <div class="flex items-center gap-1">
                <input
                  type="number"
                  :value="orderSummary.managementFee"
                  min="0"
                  class="w-20 px-2 py-0.5 rounded text-right text-[13px] tabular-nums outline-none transition-colors
                    bg-white border border-gray-200 text-gray-700 focus:border-blue-400
                    dark:bg-white/[0.06] dark:border-white/10 dark:text-gray-200 dark:focus:border-blue-500/50
                    [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  @input="emit('update:management-fee', Number(($event.target as HTMLInputElement).value))"
                />
                <span class="text-[10px] text-gray-400 dark:text-gray-500">원</span>
              </div>
            </div>
          </div>

          <!-- 구분선 -->
          <div class="w-px self-stretch bg-gray-200 dark:bg-white/[0.06]"></div>

          <!-- 최종합계 + 저장 -->
          <div class="shrink-0 w-48 flex flex-col gap-2.5">
            <div
              class="rounded-lg p-3 border bg-gradient-to-br transition-colors"
              :class="hasUnsavedComparison
                ? 'from-amber-50 to-orange-50/50 border-amber-300/60 dark:from-amber-500/[0.08] dark:to-orange-500/[0.04] dark:border-amber-500/15'
                : 'from-blue-50 to-indigo-50/50 border-blue-200/60 dark:from-blue-500/[0.08] dark:to-indigo-500/[0.04] dark:border-blue-500/15'"
            >
              <div class="text-[10px] font-medium mb-1 text-gray-500 dark:text-gray-400">
                최종합계 <span class="text-gray-400 dark:text-gray-600">(VAT 별도)</span>
                <span v-if="hasUnsavedComparison" class="ml-1 text-amber-600 dark:text-amber-400">· 저장 전</span>
              </div>
              <div class="text-right">
                <span
                  class="text-xl font-bold tabular-nums tracking-tight"
                  :class="hasUnsavedComparison ? 'text-amber-600 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400'"
                >
                  {{ formatPrice(finalAmount) }}
                </span>
                <span
                  class="text-xs font-medium ml-0.5"
                  :class="hasUnsavedComparison ? 'text-amber-500/60 dark:text-amber-400/60' : 'text-blue-500/60 dark:text-blue-400/60'"
                >원</span>
              </div>
            </div>
            <!-- 주문단가 합계 -->
            <div
              v-if="orderSaleTotal != null"
              class="rounded-lg p-3 border bg-gradient-to-br from-emerald-50 to-teal-50/50 border-emerald-200/60 dark:from-emerald-500/[0.08] dark:to-teal-500/[0.04] dark:border-emerald-500/15"
            >
              <div class="text-[10px] font-medium mb-1 text-gray-500 dark:text-gray-400">
                주문단가 합계 <span class="text-gray-400 dark:text-gray-600">(VAT 별도)</span>
              </div>
              <div class="text-right">
                <span class="text-xl font-bold tabular-nums tracking-tight text-emerald-600 dark:text-emerald-400">
                  {{ formatPrice(orderSaleTotal) }}
                </span>
                <span class="text-xs font-medium ml-0.5 text-emerald-500/60 dark:text-emerald-400/60">원</span>
              </div>
            </div>
            <button
              class="w-full px-3 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer border-0
                bg-emerald-500 text-white hover:bg-emerald-600 shadow-md shadow-emerald-500/20
                dark:hover:bg-emerald-400 dark:shadow-lg dark:shadow-emerald-500/20"
              @click="emit('save')"
            >
              <!-- save icon -->
              <svg class="inline-block w-3.5 h-3.5 mr-1.5 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M17 21H7a2 2 0 01-2-2V5a2 2 0 012-2h7l5 5v11a2 2 0 01-2 2z" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M17 21v-8H7v8M7 3v5h8" />
              </svg>
              저장하기
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 하단: Memo (접이식) -->
    <div
      v-if="memoOpen"
      class="border-t px-4 py-3 border-gray-200 dark:border-white/[0.06]"
    >
      <div class="flex items-start gap-3">
        <div class="flex items-center gap-2 shrink-0 pt-1.5">
          <div class="w-1.5 h-4 rounded-full bg-gray-500"></div>
          <span class="text-[10px] font-bold tracking-[0.15em] uppercase text-gray-500 dark:text-gray-400">Memo</span>
        </div>
        <textarea
          :value="orderSummary.memo || ''"
          class="flex-1 px-3 py-1.5 rounded-lg text-[13px] resize-none outline-none transition-colors
            bg-white border border-gray-200 text-gray-700 placeholder-gray-400 focus:border-blue-400
            dark:bg-white/[0.03] dark:border-white/[0.06] dark:text-gray-200 dark:placeholder-gray-600 dark:focus:border-blue-500/30"
          placeholder="고객 메모 또는 특이사항..."
          rows="2"
          @input="emit('update:memo', ($event.target as HTMLTextAreaElement).value)"
        ></textarea>
        <button
          class="shrink-0 p-1 border-0 bg-transparent cursor-pointer mt-1 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
          @click="memoOpen = false"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
    <div
      v-else
      class="border-t px-4 py-1.5 flex justify-center border-gray-200 dark:border-white/[0.06]"
    >
      <button
        class="text-[11px] border-0 bg-transparent cursor-pointer transition-colors text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
        @click="memoOpen = true"
      >
        <svg class="inline-block w-[9px] h-[9px] mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
        </svg>
        메모 {{ orderSummary.memo ? '(작성됨)' : '추가' }}
      </button>
    </div>
  </div>
</template>
