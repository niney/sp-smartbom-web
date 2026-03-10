import { ref, onBeforeUnmount } from 'vue'
import type { Ref } from 'vue'

export interface UseResizePanelReturn {
  originWidthPercent: Ref<number>
  isResizing: Ref<boolean>
  containerRef: Ref<HTMLElement | null>
  onDividerPointerDown: (e: PointerEvent) => void
}

export const useResizePanel = (options?: { minWidth?: number; maxWidth?: number }): UseResizePanelReturn => {
  const minWidth = options?.minWidth ?? 18
  const maxWidth = options?.maxWidth ?? 80

  const originWidthPercent = ref(42)
  const isResizing = ref(false)
  const containerRef = ref<HTMLElement | null>(null)

  let dividerStartX = 0
  let dividerStartPercent = 0

  const onDividerPointerMove = (e: PointerEvent) => {
    if (!isResizing.value || !containerRef.value) return
    e.preventDefault()
    const rect = containerRef.value.getBoundingClientRect()
    const deltaX = e.clientX - dividerStartX
    const next = dividerStartPercent + (deltaX / rect.width) * 100
    originWidthPercent.value = Math.max(minWidth, Math.min(maxWidth, Math.round(next)))
  }

  const onDividerPointerUp = () => {
    if (!isResizing.value) return
    isResizing.value = false
    document.body.style.userSelect = ''
    document.body.style.cursor = ''
    window.removeEventListener('pointermove', onDividerPointerMove)
    window.removeEventListener('pointerup', onDividerPointerUp)
  }

  const onDividerPointerDown = (e: PointerEvent) => {
    e.preventDefault()
    if (!containerRef.value) return
    dividerStartX = e.clientX
    dividerStartPercent = originWidthPercent.value
    isResizing.value = true
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    window.addEventListener('pointermove', onDividerPointerMove)
    window.addEventListener('pointerup', onDividerPointerUp)
  }

  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onDividerPointerMove)
    window.removeEventListener('pointerup', onDividerPointerUp)
  })

  return { originWidthPercent, isResizing, containerRef, onDividerPointerDown }
}
