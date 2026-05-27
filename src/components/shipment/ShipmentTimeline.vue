<script setup lang="ts">
import { computed } from 'vue'
import moment from 'moment'

const props = defineProps<{
  shippedAt: string | null
  customsClearedAt: string | null
  arrivedAt: string | null
  deliveredAt: string | null
}>()

type StepState = 'done' | 'na' | 'pending'

interface Step {
  label: string
  date: string | null
  state: StepState
}

const formatDate = (d: string | null) => (d ? moment(d).format('YYYY-MM-DD') : '')

const isDomestic = computed(() =>
  !props.customsClearedAt && (!!props.arrivedAt || !!props.deliveredAt)
)

const steps = computed<Step[]>(() => [
  {
    label: '출고',
    date: props.shippedAt,
    state: props.shippedAt ? 'done' : 'pending',
  },
  {
    label: '통관',
    date: props.customsClearedAt,
    state: props.customsClearedAt
      ? 'done'
      : isDomestic.value
        ? 'na'
        : 'pending',
  },
  {
    label: '입항',
    date: props.arrivedAt,
    state: props.arrivedAt ? 'done' : 'pending',
  },
  {
    label: '배송',
    date: props.deliveredAt,
    state: props.deliveredAt ? 'done' : 'pending',
  },
])
</script>

<template>
  <div class="flex items-center gap-1">
    <template v-for="(step, idx) in steps" :key="step.label">
      <div class="flex flex-col items-center min-w-[44px]">
        <div
          class="w-3 h-3 rounded-full border"
          :class="{
            'bg-indigo-500 border-indigo-500': step.state === 'done',
            'bg-gray-200 border-gray-300 dark:bg-gray-700 dark:border-gray-600': step.state === 'pending',
            'bg-gray-100 border-gray-300 dark:bg-gray-800 dark:border-gray-600': step.state === 'na',
          }"
          :style="step.state === 'na'
            ? 'background-image: repeating-linear-gradient(45deg, transparent 0 2px, rgba(156,163,175,0.6) 2px 3px);'
            : ''"
          :title="step.state === 'na' ? `${step.label}: 해당 없음 (국내건)` : (step.date ? `${step.label}: ${formatDate(step.date)}` : `${step.label}: 미입력`)"
        ></div>
        <span
          class="text-[10px] mt-0.5"
          :class="step.state === 'done'
            ? 'text-gray-700 dark:text-gray-300 font-medium'
            : 'text-gray-400 dark:text-gray-500'"
        >{{ step.label }}</span>
      </div>
      <div
        v-if="idx < steps.length - 1"
        class="flex-1 h-0.5 min-w-[12px] -mt-3"
        :class="step.state === 'done'
          ? 'bg-indigo-500'
          : 'bg-gray-200 dark:bg-gray-700'"
      ></div>
    </template>
  </div>
</template>
