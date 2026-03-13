<script setup lang="ts">
import { computed } from 'vue'
import type { SpEstimateItemDTO } from '../../types/bom'
import SelectBox from '../ui/SelectBox.vue'
import type { SelectOption } from '../ui/SelectBox.vue'
import NumberInput from '../ui/NumberInput.vue'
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

const props = defineProps<{ item: SpEstimateItemDTO }>()
const emit = defineEmits<{ 'item-changed': [] }>()

const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const imageUrl = computed(() => {
  const parts = props.item.analysisMeta.parts
  if (!parts) return null
  if (parts.serviceType === 'samplepcb' && (parts.size === 'AXIAL' || parts.size === 'DIP')) {
    return `${samplepcbUrl}/img/pcb/${parts.size.toLowerCase()}.jpg`
  }
  return parts.photoUrl || null
})

const priceOptions = computed(() => getPriceOptions(props.item))

const selectBoxOptions = computed<SelectOption[]>(() =>
  priceOptions.value.map((price, idx) => ({
    value: `${idx}`,
    label: `${price.pkg} ${getPriceSteps(price)}개 이상`,
  }))
)

const selectedPkgIndex = computed(() => {
  if (!props.item.selectedPrice?.pkg || !props.item.analysisMeta.parts?.prices) return ''
  const idx = priceOptions.value.findIndex(p => p.pkg === props.item.selectedPrice?.pkg)
  return idx >= 0 ? `${idx}` : ''
})

const handlePkgSelect = (value: string) => {
  if (!props.item.analysisMeta.parts?.prices) return
  if (!value) {
    props.item.selectedPrice = null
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

const handleQtyChange = (value: number | string) => {
  const numQty = typeof value === 'string' ? parseInt(value) : value
  if (numQty > 0) {
    updateItemQty(props.item, numQty)
    emit('item-changed')
  }
}
</script>

<template>
  <div v-if="item.analysisMeta.parts" class="flex gap-6 items-start p-5">
    <!-- 이미지 -->
    <div class="shrink-0 w-20 h-20 rounded-lg overflow-hidden flex items-center justify-center bg-gray-200 dark:bg-gray-700">
      <img
        v-if="imageUrl"
        :src="imageUrl"
        :alt="item.analysisMeta.parts.partName"
        class="max-w-full max-h-full object-contain"
      />
      <span v-else class="text-[11px] text-gray-500 text-center">No Image</span>
    </div>

    <!-- 설명 -->
    <div class="flex-1 flex flex-col gap-2 items-start text-left min-w-0">
      <div class="text-sm text-gray-800 dark:text-gray-200">
        {{ item.analysisMeta.parts.description || 'No description' }}
      </div>
      <div
        v-if="item.analysisMeta.parts.packaging?.field1 || item.analysisMeta.parts.packaging?.field2"
        class="text-[13px] text-gray-600 dark:text-gray-300"
      >
        {{ item.analysisMeta.parts.packaging?.field1 || '' }} {{ item.analysisMeta.parts.packaging?.field2 || '' }}
      </div>
      <div
        v-if="item.analysisMeta.referenceValue"
        class="text-[13px] text-gray-600 dark:text-gray-300 max-w-[300px] truncate"
        :title="item.analysisMeta.referenceValue"
      >
        {{ item.analysisMeta.referenceValue }}
      </div>
    </div>

    <!-- 가격 정보 -->
    <div class="shrink-0 text-right">
      <div v-if="item.analysisMeta.parts.prices?.length" class="space-y-2">
        <!-- 패키지 선택 + 수량 + 가격 -->
        <div class="flex items-center justify-end gap-3 flex-nowrap">
          <SelectBox
            :options="selectBoxOptions"
            :model-value="selectedPkgIndex"
            placeholder="패키지 선택"
            :show-empty-option="true"
            empty-option-label="패키지 선택"
            @update:model-value="handlePkgSelect"
          />

          <NumberInput
            :model-value="item.selectedPrice?.qty || ''"
            placeholder="수량"
            :min="1"
            @update:model-value="handleQtyChange"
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
          v-for="(price, pIndex) in item.analysisMeta.parts.prices"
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
