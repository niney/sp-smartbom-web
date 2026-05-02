<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
  data?: any
}

const props = withDefaults(defineProps<{
  options: SelectOption[]
  modelValue: string
  placeholder?: string
  showEmptyOption?: boolean
  emptyOptionLabel?: string
  disabled?: boolean
  autoWidth?: boolean
}>(), {
  options: () => [],
  modelValue: '',
  placeholder: '선택',
  showEmptyOption: false,
  emptyOptionLabel: '선택 안함',
  disabled: false,
  autoWidth: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const containerRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const measureRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const measuredWidth = ref<number | null>(null)

const dropdownStyle = ref<{ top: string; left: string; width: string; transform?: string }>({
  top: '0px',
  left: '0px',
  width: '0px',
})
const dropUp = ref(false)

const DROPDOWN_MAX_HEIGHT = 200
const VIEWPORT_MARGIN = 8

const updateDropdownPosition = () => {
  if (!triggerRef.value) return
  const rect = triggerRef.value.getBoundingClientRect()
  const spaceBelow = window.innerHeight - rect.bottom
  const spaceAbove = rect.top
  const needed = DROPDOWN_MAX_HEIGHT + VIEWPORT_MARGIN

  // 아래 공간 부족하고 위 공간이 더 넓으면 위로 펼침
  const flipUp = spaceBelow < needed && spaceAbove > spaceBelow
  dropUp.value = flipUp

  dropdownStyle.value = {
    top: flipUp ? `${rect.top}px` : `${rect.bottom}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    transform: flipUp ? 'translateY(-100%)' : undefined,
  }
}

const updateMeasuredWidth = () => {
  if (!props.autoWidth || !measureRef.value) return
  measuredWidth.value = null
  nextTick(() => {
    if (!measureRef.value) return
    const children = measureRef.value.children
    let maxW = 0
    for (let i = 0; i < children.length; i++) {
      maxW = Math.max(maxW, (children[i] as HTMLElement).offsetWidth)
    }
    measuredWidth.value = maxW + 54
  })
}

watch(() => [props.options, props.autoWidth, props.showEmptyOption, props.emptyOptionLabel], () => {
  if (props.autoWidth) nextTick(updateMeasuredWidth)
}, { immediate: true })

const hasValue = computed(() => props.modelValue !== '' && props.modelValue != null)

const displayLabel = computed(() => {
  const selected = props.options.find(opt => opt.value === props.modelValue)
  return selected?.label || props.placeholder
})

const toggleDropdown = () => {
  if (props.disabled) return
  const next = !isOpen.value
  isOpen.value = next
  if (next) {
    nextTick(() => {
      updateDropdownPosition()
      scrollToSelected()
    })
  }
}

const scrollToSelected = () => {
  if (!props.modelValue || !dropdownRef.value) return
  const el = dropdownRef.value.querySelector(`[data-value="${props.modelValue}"]`) as HTMLElement
  if (el) {
    const dh = dropdownRef.value.clientHeight
    dropdownRef.value.scrollTop = el.offsetTop - dh / 2 + el.clientHeight / 2
  }
}

const selectOption = (option: SelectOption) => {
  if (option.disabled) return
  emit('update:modelValue', option.value)
  isOpen.value = false
}

const selectEmpty = () => {
  emit('update:modelValue', '')
  isOpen.value = false
}

const onDocumentClick = (e: MouseEvent) => {
  const target = e.target as Node
  const insideTrigger = containerRef.value?.contains(target)
  const insideDropdown = dropdownRef.value?.contains(target)
  if (!insideTrigger && !insideDropdown) {
    isOpen.value = false
  }
}

const onWindowChange = () => {
  if (isOpen.value) updateDropdownPosition()
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('resize', onWindowChange)
  // 캡처 단계로 들어가야 내부 스크롤 컨테이너의 스크롤도 잡힘
  window.addEventListener('scroll', onWindowChange, true)
})
onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
  window.removeEventListener('resize', onWindowChange)
  window.removeEventListener('scroll', onWindowChange, true)
})
</script>

<template>
  <div ref="containerRef" class="relative inline-block text-left" :style="autoWidth && measuredWidth ? { minWidth: measuredWidth + 'px' } : undefined">
    <!-- 너비 측정용 숨김 요소 -->
    <div v-if="autoWidth" ref="measureRef" class="absolute invisible h-0 overflow-hidden whitespace-nowrap text-sm pointer-events-none">
      <span v-if="showEmptyOption">{{ emptyOptionLabel }}</span>
      <span v-for="opt in options" :key="opt.value" class="block">{{ opt.label }}</span>
    </div>
    <!-- 트리거 버튼 -->
    <button
      ref="triggerRef"
      type="button"
      class="flex items-center justify-between gap-2 px-3 py-1.5 text-sm rounded-md border cursor-pointer w-full transition-all
        bg-gray-100 text-gray-700 border-gray-300
        dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600
        disabled:opacity-50 disabled:cursor-not-allowed"
      :class="{
        'rounded-b-none': isOpen && !dropUp,
        'rounded-t-none': isOpen && dropUp,
      }"
      :disabled="disabled"
      @click="toggleDropdown"
    >
      <span class="whitespace-nowrap" :class="{ 'text-gray-400 dark:text-gray-500': !hasValue }">
        {{ displayLabel }}
      </span>
      <svg
        class="shrink-0 opacity-60 transition-transform"
        :class="{ 'rotate-180': isOpen }"
        width="16" height="16" viewBox="0 0 24 24" fill="none"
      >
        <path d="M6 9L12 15L18 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>

    <!-- 드롭다운 (body 직속으로 teleport) -->
    <Teleport to="body">
      <div
        v-if="isOpen"
        ref="dropdownRef"
        class="fixed border shadow-md z-[1000] max-h-[200px] overflow-y-auto
          bg-white border-gray-300
          dark:bg-gray-800 dark:border-gray-600"
        :class="dropUp ? 'border-b-0 rounded-t-md' : 'border-t-0 rounded-b-md'"
        :style="dropdownStyle"
      >
        <!-- 빈 옵션 -->
        <div
          v-if="showEmptyOption"
          class="flex items-center justify-between px-2 py-1.5 mx-1 my-0.5 rounded cursor-pointer text-sm text-gray-400
            hover:bg-gray-100 dark:hover:bg-gray-700"
          @click="selectEmpty"
        >
          <span>{{ emptyOptionLabel }}</span>
          <svg v-if="modelValue === ''" width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M20 6L9 17L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-blue-500"/>
          </svg>
        </div>

        <!-- 옵션 목록 -->
        <template v-if="options.length > 0">
          <div
            v-for="option in options"
            :key="option.value"
            :data-value="option.value"
            class="flex items-center justify-between px-2 py-1.5 mx-1 my-0.5 rounded cursor-pointer text-sm
              text-gray-600 dark:text-gray-300
              hover:bg-gray-100 dark:hover:bg-gray-700"
            :class="{
              'opacity-50 cursor-not-allowed': option.disabled,
            }"
            @click="selectOption(option)"
          >
            <span>{{ option.label }}</span>
            <svg v-if="option.value === modelValue" width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M20 6L9 17L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-blue-500"/>
            </svg>
          </div>
        </template>

        <!-- 빈 상태 -->
        <div v-else class="px-2 py-1.5 mx-1 text-sm text-gray-400 opacity-50">
          옵션 없음
        </div>
      </div>
    </Teleport>
  </div>
</template>
