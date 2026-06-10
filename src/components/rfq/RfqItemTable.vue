<script setup lang="ts">
import { computed } from 'vue'
import type { ItemDTO } from '../../views/RfqHistory.types'
import { getBomQty, getNeededQty } from './rfqQty'

const props = defineProps<{
  items: ItemDTO[]
  setQuantity?: number | null
  spareQuantity?: number | null
}>()

const emit = defineEmits<{
  'update-unit-price': [index: number, value: number]
  'update-qty': [index: number, value: number]
  'update-stock': [index: number, value: number]
  'update-date-code': [index: number, value: string]
  'update-delivery-date': [index: number, value: string]
}>()

// 세트수량 정보가 내려온 견적서만 set-aware 동작 (RfqDetail.hasSetInfo와 동일 기준)
const hasSetInfo = computed(() => props.setQuantity != null || props.spareQuantity != null)

const neededQty = (item: ItemDTO): number => getNeededQty(item, props.setQuantity, props.spareQuantity)

// 입력 전 기본 수량 — RfqDetail.getDefaultQty와 동일하게 필요수량으로 보정
const defaultQty = (item: ItemDTO): number => {
  const base = item.selectedPrice?.qty ?? item.qty ?? 0
  if (!hasSetInfo.value) return base
  return Math.max(base, neededQty(item))
}

const getPrice = (item: ItemDTO) => {
  if (item.partnerSelectedPrice) return item.partnerSelectedPrice
  return { pkg: item.selectedPrice?.pkg ?? null, breakQuantity: 0, unitPrice: 0, qty: defaultQty(item), moq: 0, stock: item.qty || 0 }
}

// 입력 수량이 세트 반영 필요수량에 못 미치는지
const isUnderNeeded = (item: ItemDTO): boolean => {
  if (!hasSetInfo.value) return false
  return (getPrice(item).qty ?? item.qty ?? 0) < neededQty(item)
}

const neededQtyTooltip = (item: ItemDTO): string =>
  `BOM ${getBomQty(item)}개 × (세트 ${props.setQuantity ?? 1} + 예비 ${props.spareQuantity ?? 0}) = ${neededQty(item).toLocaleString()}개`

const underNeededCount = computed(() => {
  if (!hasSetInfo.value) return 0
  return props.items.filter(isUnderNeeded).length
})

const onUnitPriceInput = (index: number, event: Event) => {
  const raw = (event.target as HTMLInputElement).value.replace(/[^0-9]/g, '')
  const value = Number(raw) || 0
  emit('update-unit-price', index, value)
}

const onQtyInput = (index: number, event: Event) => {
  const raw = (event.target as HTMLInputElement).value.replace(/[^0-9]/g, '')
  const value = Number(raw) || 0
  emit('update-qty', index, value)
}

const onStockInput = (index: number, event: Event) => {
  const raw = (event.target as HTMLInputElement).value.replace(/[^0-9]/g, '')
  const value = Number(raw) || 0
  emit('update-stock', index, value)
}

const toDateValue = (v: string | null | undefined) => {
  if (!v) return ''
  return v.substring(0, 10)
}

const totalEstimatePrice = computed(() => {
  return props.items.reduce((sum, item) => {
    const price = getPrice(item)
    const sub = (price.unitPrice || 0) * (price.qty ?? item.qty ?? 0)
    return sum + sub
  }, 0)
})
</script>

<template>
  <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
    <table class="w-full text-sm text-left">
      <thead class="bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">
        <tr class="h-[40px]">
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-14">NO</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase">제품명</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase">상세</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase">제조사</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-24 text-right">재고</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-24">D/C</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-20 text-right">MOQ</th>
          <th v-if="hasSetInfo" class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-24 text-right">필요수량</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-20 text-right">수량</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-28 text-right">단가</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-28 text-right">합계금액</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-36">납기일</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
        <tr
          v-for="(item, index) in items"
          :key="index"
          class="h-[44px] hover:bg-gray-50 dark:hover:bg-gray-800/50"
        >
          <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>
          <td class="px-4 py-2 text-gray-900 font-medium dark:text-white">{{ item.partName || '-' }}</td>
          <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ item.description || '-' }}</td>
          <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ item.manufacturerName || '-' }}</td>
          <td class="px-4 py-2">
            <input
              type="text"
              inputmode="numeric"
              :value="getPrice(item)?.stock ?? ''"
              @keydown="!$event.ctrlKey && !$event.metaKey && $event.key.length === 1 && !/[0-9]/.test($event.key) && $event.preventDefault()"
              @input="onStockInput(index, $event)"
              placeholder="-"
              class="w-full rounded border border-gray-200 px-2 py-1 text-sm text-right text-gray-900 placeholder-gray-300 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-600"
            />
          </td>
          <td class="px-4 py-2">
            <input
              type="text"
              :value="item.partnerDateCode || ''"
              @input="emit('update-date-code', index, ($event.target as HTMLInputElement).value)"
              placeholder="-"
              class="w-full rounded border border-gray-200 px-2 py-1 text-sm text-gray-900 placeholder-gray-300 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-600"
            />
          </td>
          <td class="px-4 py-2 text-right text-gray-500 dark:text-gray-400">{{ getPrice(item)?.moq ?? '-' }}</td>
          <td v-if="hasSetInfo" class="px-4 py-2 text-right text-indigo-600 dark:text-indigo-400 font-medium" :title="neededQtyTooltip(item)">
            {{ neededQty(item).toLocaleString() }}
          </td>
          <td class="px-4 py-2">
            <input
              type="text"
              inputmode="numeric"
              :value="getPrice(item).qty ?? item.qty ?? ''"
              :title="isUnderNeeded(item) ? `필요수량 미달 — ${neededQtyTooltip(item)}` : undefined"
              @keydown="!$event.ctrlKey && !$event.metaKey && $event.key.length === 1 && !/[0-9]/.test($event.key) && $event.preventDefault()"
              @input="onQtyInput(index, $event)"
              placeholder="-"
              class="w-full rounded border px-2 py-1 text-sm text-right text-gray-900 placeholder-gray-300 outline-none dark:bg-gray-800 dark:text-white dark:placeholder-gray-600"
              :class="isUnderNeeded(item)
                ? 'border-rose-400 focus:border-rose-500 dark:border-rose-500/60'
                : 'border-gray-200 focus:border-indigo-500 dark:border-gray-600'"
            />
            <p v-if="isUnderNeeded(item)" class="mt-0.5 text-right text-[10px] text-rose-500 dark:text-rose-400">필요수량 미달</p>
          </td>
          <td class="px-4 py-2">
            <input
              type="text"
              inputmode="numeric"
              :value="getPrice(item).unitPrice || ''"
              @keydown="!$event.ctrlKey && !$event.metaKey && $event.key.length === 1 && !/[0-9]/.test($event.key) && $event.preventDefault()"
              @input="onUnitPriceInput(index, $event)"
              placeholder="-"
              class="w-full rounded border border-gray-200 px-2 py-1 text-sm text-right text-gray-900 placeholder-gray-300 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-600"
            />
          </td>
          <td class="px-4 py-2 text-right font-medium text-gray-900 dark:text-white">
            {{ (getPrice(item).unitPrice && (getPrice(item).qty ?? item.qty)) ? (getPrice(item).unitPrice * (getPrice(item).qty ?? item.qty)).toLocaleString() : '-' }}
          </td>
          <td class="px-4 py-2">
            <input
              type="date"
              :value="toDateValue(item.partnerDeliveryDate)"
              @input="emit('update-delivery-date', index, ($event.target as HTMLInputElement).value)"
              class="w-full rounded border border-gray-200 px-2 py-1 text-sm text-gray-900 placeholder-gray-300 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-600 dark:[color-scheme:dark]"
            />
          </td>
        </tr>
      </tbody>
      <tfoot class="border-t border-gray-200 bg-gray-50/50 dark:border-gray-700 dark:bg-gray-800/30">
        <tr class="h-[44px]">
          <td :colspan="hasSetInfo ? 10 : 9" class="px-4 py-2 text-right text-sm font-semibold text-gray-700 dark:text-gray-300">
            <span
              v-if="underNeededCount > 0"
              class="mr-3 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
            >필요수량 미달 {{ underNeededCount }}건</span>
            총 합계금액
          </td>
          <td class="px-4 py-2 text-right text-sm font-bold text-gray-900 dark:text-white">
            {{ totalEstimatePrice ? totalEstimatePrice.toLocaleString() + '원' : '-' }}
          </td>
          <td></td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
