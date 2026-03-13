import { ref, nextTick } from 'vue'
import type { Ref, ComputedRef } from 'vue'
import type { SpEstimateItemDTO } from '../types/bom'

export interface UseScrollSyncOptions {
  pcbItemList: Ref<SpEstimateItemDTO[]>
  isOriginVisible: ComputedRef<boolean>
}

export interface UseScrollSyncReturn {
  expandedRows: Ref<Set<number>>
  originScrollRef: Ref<HTMLElement | null>
  resultScrollRef: Ref<HTMLElement | null>
  originRowRefs: Ref<HTMLElement[]>
  resultRowRefs: Ref<HTMLElement[]>
  originExpandRefs: Ref<HTMLElement[]>
  resultExpandRefs: Ref<HTMLElement[]>
  toggleRow: (index: number) => void
  syncScroll: (source: 'origin' | 'result') => void
  syncRowHeights: () => void
  setOriginRowRef: (el: any, index: number) => void
  setResultRowRef: (el: any, index: number) => void
  setOriginExpandRef: (el: any, index: number) => void
  setResultExpandRef: (el: any, index: number) => void
}

export const useScrollSync = (options: UseScrollSyncOptions): UseScrollSyncReturn => {
  const { isOriginVisible } = options

  const expandedRows = ref<Set<number>>(new Set())
  const originScrollRef = ref<HTMLElement | null>(null)
  const resultScrollRef = ref<HTMLElement | null>(null)
  const originRowRefs = ref<HTMLElement[]>([])
  const resultRowRefs = ref<HTMLElement[]>([])
  const originExpandRefs = ref<HTMLElement[]>([])
  const resultExpandRefs = ref<HTMLElement[]>([])

  let syncingScroll = ''

  const syncScroll = (source: 'origin' | 'result') => {
    if (syncingScroll) return
    const src = source === 'origin' ? originScrollRef.value : resultScrollRef.value
    const tgt = source === 'origin' ? resultScrollRef.value : originScrollRef.value
    if (!src || !tgt) return
    syncingScroll = source
    tgt.scrollTop = src.scrollTop
    requestAnimationFrame(() => { syncingScroll = '' })
  }

  const syncRowHeights = () => {
    if (!isOriginVisible.value) return
    const oRows = originRowRefs.value
    const rRows = resultRowRefs.value

    for (let i = 0; i < oRows.length; i++) {
      const o = oRows[i]
      const r = rRows[i]
      if (o) o.style.height = ''
      if (r) r.style.height = ''
    }
    for (let i = 0; i < originExpandRefs.value.length; i++) {
      const oExp = originExpandRefs.value[i]
      const rExp = resultExpandRefs.value[i]
      if (oExp) oExp.style.height = ''
      if (rExp) rExp.style.height = ''
    }

    nextTick(() => {
      for (let i = 0; i < oRows.length; i++) {
        const oRow = oRows[i]
        const rRow = rRows[i]
        if (!oRow || !rRow) continue
        const maxH = Math.max(oRow.offsetHeight, rRow.offsetHeight)
        oRow.style.height = `${maxH}px`
        rRow.style.height = `${maxH}px`
      }
      for (let i = 0; i < originExpandRefs.value.length; i++) {
        const oExp = originExpandRefs.value[i]
        const rExp = resultExpandRefs.value[i]
        if (!oExp || !rExp) continue
        const maxH = Math.max(oExp.offsetHeight, rExp.offsetHeight)
        oExp.style.height = `${maxH}px`
        rExp.style.height = `${maxH}px`
      }
    })
  }

  const toggleRow = (index: number) => {
    if (expandedRows.value.has(index)) {
      expandedRows.value.delete(index)
    } else {
      expandedRows.value.add(index)
    }
    nextTick(syncRowHeights)
  }

  const setOriginRowRef = (el: any, index: number) => {
    if (el) originRowRefs.value[index] = el
  }
  const setResultRowRef = (el: any, index: number) => {
    if (el) resultRowRefs.value[index] = el
  }
  const setOriginExpandRef = (el: any, index: number) => {
    if (el) originExpandRefs.value[index] = el
  }
  const setResultExpandRef = (el: any, index: number) => {
    if (el) resultExpandRefs.value[index] = el
  }

  return {
    expandedRows,
    originScrollRef,
    resultScrollRef,
    originRowRefs,
    resultRowRefs,
    originExpandRefs,
    resultExpandRefs,
    toggleRow,
    syncScroll,
    syncRowHeights,
    setOriginRowRef,
    setResultRowRef,
    setOriginExpandRef,
    setResultExpandRef,
  }
}
