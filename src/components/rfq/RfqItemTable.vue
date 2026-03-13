<script setup lang="ts">
import type { PcbItem } from '../../types/bom'
import type { MetaItemData } from '../../views/RfqHistory.types'

const props = defineProps<{
  items: PcbItem[]
  metaItem: Record<string, MetaItemData> | null
}>()

const emit = defineEmits<{
  'update-estimate-price': [uuid: string, value: string]
}>()

const getDesignator = (item: PcbItem): string =>
  item.referencePrefix || item.number?.[0] || '-'

const getEstimatePrice = (item: PcbItem): string =>
  props.metaItem?.[item.uuid]?.estimatePrice ?? ''

const onEstimatePriceInput = (item: PcbItem, event: Event) => {
  const value = (event.target as HTMLInputElement).value
  emit('update-estimate-price', item.uuid, value)
}
</script>

<template>
  <div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
    <table class="w-full text-sm text-left">
      <thead class="bg-gray-50 border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">
        <tr class="h-[40px]">
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-14">NO</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase">DESIGNATOR</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase">MPN</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase">MANUFACTURER</th>
          <th class="px-4 py-2 text-xs font-medium text-gray-400 uppercase w-36">견적가</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
        <tr
          v-for="(item, index) in items"
          :key="index"
          class="h-[44px] hover:bg-gray-50 dark:hover:bg-gray-800/50"
        >
          <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ index + 1 }}</td>
          <td class="px-4 py-2 text-gray-900 font-medium dark:text-white">{{ getDesignator(item) }}</td>
          <td class="px-4 py-2">
            <span v-if="item.parts" class="text-gray-900 dark:text-white">{{ item.parts.partName }}</span>
            <span v-else class="text-gray-400">-</span>
          </td>
          <td class="px-4 py-2">
            <span v-if="item.parts" class="text-gray-500 dark:text-gray-400">{{ item.parts.manufacturerName }}</span>
            <span v-else class="text-gray-400">-</span>
          </td>
          <td class="px-4 py-2">
            <input
              type="text"
              :value="getEstimatePrice(item)"
              @input="onEstimatePriceInput(item, $event)"
              placeholder="-"
              class="w-full rounded border border-gray-200 px-2 py-1 text-sm text-right text-gray-900 placeholder-gray-300 outline-none focus:border-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white dark:placeholder-gray-600"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
