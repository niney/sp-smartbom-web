<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: number | string
  placeholder?: string
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}>(), {
  modelValue: '',
  placeholder: '',
  min: 0,
  max: Infinity,
  step: 1,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: number | string]
  change: [value: number]
}>()

const numericValue = computed(() => {
  const val = Number(props.modelValue)
  return isNaN(val) ? 0 : val
})

const isMinDisabled = computed(() => numericValue.value <= props.min)
const isMaxDisabled = computed(() => numericValue.value >= props.max)

const emitValue = (value: number) => {
  const clamped = Math.max(props.min, Math.min(props.max, value))
  emit('update:modelValue', clamped)
  emit('change', clamped)
}

const onInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  const value = target.value === '' ? '' : Number(target.value)
  emit('update:modelValue', value)
}

const onBlur = () => {
  if (props.modelValue === '' || props.modelValue === null) return
  const value = Number(props.modelValue)
  if (!isNaN(value)) {
    emitValue(value)
  }
}

const increase = () => emitValue(numericValue.value + props.step)
const decrease = () => emitValue(numericValue.value - props.step)
</script>

<template>
  <div class="flex items-center border rounded-md overflow-hidden
    bg-white border-gray-300
    dark:bg-gray-800 dark:border-gray-600"
  >
    <!-- 감소 버튼 -->
    <button
      type="button"
      class="flex items-center justify-center w-7 h-7 shrink-0 border-r cursor-pointer transition-all
        border-gray-300 text-gray-500
        dark:border-gray-600 dark:text-gray-400
        hover:bg-gray-100 hover:text-gray-700
        dark:hover:bg-gray-700 dark:hover:text-gray-200
        disabled:cursor-not-allowed disabled:text-gray-300 dark:disabled:text-gray-600"
      :disabled="disabled || isMinDisabled"
      @click="decrease"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
        <path d="M5 12H19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    </button>

    <!-- 입력 -->
    <input
      type="number"
      :value="modelValue"
      :placeholder="placeholder"
      :min="min"
      :max="max"
      :step="step"
      class="flex-1 w-0 min-w-[40px] px-2 py-1.5 text-sm text-center border-none outline-none bg-transparent
        text-gray-700 dark:text-gray-200
        placeholder:text-gray-400 dark:placeholder:text-gray-500
        [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      :disabled="disabled"
      @input="onInput"
      @blur="onBlur"
    />

    <!-- 증가 버튼 -->
    <button
      type="button"
      class="flex items-center justify-center w-7 h-7 shrink-0 border-l cursor-pointer transition-all
        border-gray-300 text-gray-500
        dark:border-gray-600 dark:text-gray-400
        hover:bg-gray-100 hover:text-gray-700
        dark:hover:bg-gray-700 dark:hover:text-gray-200
        disabled:cursor-not-allowed disabled:text-gray-300 dark:disabled:text-gray-600"
      :disabled="disabled || isMaxDisabled"
      @click="increase"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
        <path d="M12 5V19M5 12H19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    </button>
  </div>
</template>
