<script setup lang="ts">
import { computed } from 'vue'
import type { PcbItem } from '../../types/bom'
import {
  formatPrice,
  getPriceOptions,
  getPriceSteps,
  updateItemQty,
  applyPackageSelection,
  isActiveRange,
  isUnderMoq,
  getMoq,
  getCalculatedPrice,
} from '../../services/priceService'

const props = defineProps<{ item: PcbItem }>()
const emit = defineEmits<{ 'item-changed': [] }>()

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const imageUrl = computed(() => {
  const parts = props.item.parts
  if (!parts) return null
  if (parts.serviceType === 'samplepcb' && (parts.size === 'AXIAL' || parts.size === 'DIP')) {
    return `${samplepcbUrl}/img/pcb/${parts.size.toLowerCase()}.jpg`
  }
  return parts.photoUrl || null
})

const priceOptions = computed(() => getPriceOptions(props.item))

const selectedPkgIndex = computed(() => {
  if (!props.item.selectedPrice?.pkg || !props.item.parts?.prices) return ''
  const idx = priceOptions.value.findIndex(p => p.pkg === props.item.selectedPrice?.pkg)
  return idx >= 0 ? `${idx}` : ''
})

const handlePkgSelect = (event: Event) => {
  const value = (event.target as HTMLSelectElement).value
  if (!props.item.parts?.prices) return
  if (!value) {
    props.item.selectedPrice = undefined
    emit('item-changed')
    return
  }
  const idx = parseInt(value)
  const price = priceOptions.value[idx]
  if (price) {
    applyPackageSelection(props.item, price)
  }
  emit('item-changed')
}

const handleQtyInput = (event: Event) => {
  const value = parseInt((event.target as HTMLInputElement).value)
  if (value > 0) {
    updateItemQty(props.item, value)
    emit('item-changed')
  }
}
</script>

<template>
  <div v-if="item.parts" class="flex gap-6 items-start p-5">
    <!-- 이미지 -->
    <div class="shrink-0 w-20 h-20 rounded-lg overflow-hidden flex items-center justify-center bg-gray-200 dark:bg-gray-700">
      <img
        v-if="imageUrl"
        :src="imageUrl"
        :alt="item.parts.partName"
        class="max-w-full max-h-full object-contain"
      />
      <span v-else class="text-[11px] text-gray-500 text-center">No Image</span>
    </div>

    <!-- 설명 -->
    <div class="flex-1 flex flex-col gap-1.5 items-start text-left min-w-0">
      <div class="text-sm text-gray-800 dark:text-gray-200">
        {{ item.parts.description || 'No description' }}
      </div>
      <div
        v-if="item.parts.packaging?.field1 || item.parts.packaging?.field2"
        class="text-[13px] text-gray-600 dark:text-gray-300"
      >
        {{ item.parts.packaging?.field1 || '' }} {{ item.parts.packaging?.field2 || '' }}
      </div>
      <div
        v-if="item.referenceValue"
        class="text-[13px] text-gray-600 dark:text-gray-300 max-w-[300px] truncate"
        :title="item.referenceValue"
      >
        {{ item.referenceValue }}
      </div>
    </div>

    <!-- 가격 정보 -->
    <div class="shrink-0 text-right">
      <div v-if="item.parts.prices?.length" class="space-y-2">
        <!-- 패키지 선택 + 수량 + 가격 -->
        <div class="flex items-center justify-end gap-3 flex-nowrap">
          <select
            :value="selectedPkgIndex"
            @change="handlePkgSelect"
            class="text-xs border rounded px-2 py-1.5 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300 border-gray-300 text-gray-700 min-w-[120px]"
          >
            <option value="">패키지 선택</option>
            <option
              v-for="(price, pIdx) in priceOptions"
              :key="pIdx"
              :value="pIdx"
            >
              {{ price.pkg }} {{ getPriceSteps(price) }}개 이상
            </option>
          </select>

          <input
            type="number"
            :value="item.selectedPrice?.qty || ''"
            placeholder="수량"
            min="1"
            @input="handleQtyInput"
            class="text-xs border rounded px-2 py-1.5 w-20 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300 border-gray-300 text-gray-700 text-right"
          />

          <div v-if="item.selectedPrice" class="text-sm text-right min-w-[80px]">
            <div v-if="isUnderMoq(item)" class="text-red-500 text-xs">
              MOQ: {{ getMoq(item) }}개
            </div>
            <div class="font-medium text-gray-800 dark:text-gray-200">
              {{ formatPrice(getCalculatedPrice(item)) }}원
            </div>
          </div>
        </div>

        <!-- 단계별 가격 -->
        <div
          v-for="(price, pIndex) in item.parts.prices"
          :key="pIndex"
          v-show="!item.selectedPrice?.pkg || item.selectedPrice?.pkg === price.pkg"
          class="text-sm"
        >
          <div class="flex justify-end gap-3 mb-1 text-gray-600 dark:text-gray-400">
            <span>{{ price.pkg }}</span>
            <span>MOQ: {{ price.moq }}</span>
            <span>재고: {{ price.stock }}</span>
          </div>
          <div class="border-t mb-2 border-gray-200 dark:border-gray-600"></div>
          <div class="grid grid-cols-3 gap-x-4 gap-y-1">
            <div
              v-for="(step, sIndex) in price.priceSteps"
              :key="sIndex"
              class="flex justify-end gap-1 whitespace-nowrap"
              :class="isActiveRange(item, price, step)
                ? 'text-blue-500 dark:text-blue-400 font-medium'
                : 'text-gray-500 dark:text-gray-400'"
            >
              <span>{{ step.breakQuantity }}개 이상:</span>
              <span class="text-right">{{ formatPrice(step.unitPrice) }}원</span>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="text-sm text-gray-400 dark:text-gray-500">
        가격 정보 없음
      </div>
    </div>
  </div>
  <div v-else class="text-sm text-gray-400 p-5">매칭된 부품 정보가 없습니다.</div>
</template>
