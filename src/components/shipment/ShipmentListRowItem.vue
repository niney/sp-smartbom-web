<script setup lang="ts">
import { statusStyle } from '../../utils/statusStyle'
import type { ShipmentListRow } from '../../views/ShipmentTracking.types'

// flat  : itName 을 메인으로 (관리자/협력사 기존 목록)
// grouped: partnerName 을 메인으로 (마스터딜러 그룹 — itName 은 그룹 헤더에 있음)
withDefaults(
  defineProps<{
    row: ShipmentListRow
    selected: boolean
    mode?: 'flat' | 'grouped'
    dimmed?: boolean
  }>(),
  { mode: 'flat', dimmed: false },
)

defineEmits<{ (e: 'select'): void }>()
</script>

<template>
  <li
    class="px-3 py-2.5 cursor-pointer transition-colors"
    :class="[
      selected ? 'bg-indigo-50 dark:bg-indigo-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40',
      dimmed ? 'opacity-50' : '',
    ]"
    @click="$emit('select')"
  >
    <div class="flex items-center gap-2">
      <span class="flex-1 min-w-0 truncate text-sm text-gray-900 dark:text-white">
        {{ mode === 'grouped' ? row.partnerName || '-' : row.itName }}
      </span>
      <span
        v-if="!row.started"
        class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] text-gray-400 border border-dashed border-gray-300 dark:border-gray-600"
      >미시작</span>
      <span
        v-else-if="row.allDone"
        class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium"
        :class="statusStyle('완료')"
      >완료</span>
      <span
        v-else
        class="shrink-0 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300"
      >{{ row.doneCount }}/{{ row.shipmentCount }} 완료</span>
    </div>
    <div class="flex items-center gap-2 mt-0.5">
      <span class="text-[11px] text-gray-500 dark:text-gray-400 truncate">
        {{ mode === 'grouped' ? row.itName : row.partnerName || '-' }}
      </span>
      <span
        v-if="row.orderStatus"
        class="shrink-0 inline-block rounded-full px-1.5 py-0.5 text-[10px]"
        :class="statusStyle(row.orderStatus)"
      >{{ row.orderStatus }}</span>
    </div>
  </li>
</template>
