import { ref, watch } from 'vue'

export type AppMode = 'BOM' | 'PCB'

const STORAGE_KEY = 'app_mode'
const stored = localStorage.getItem(STORAGE_KEY) as AppMode | null
const mode = ref<AppMode>(stored === 'PCB' ? 'PCB' : 'BOM')

watch(mode, (val) => {
  localStorage.setItem(STORAGE_KEY, val)
})

function setMode(next: AppMode) {
  mode.value = next
}

export function useAppMode() {
  return { mode, setMode }
}
