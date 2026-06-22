<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import moment from 'moment'
import { authFetch } from '../services/fetchService'
import { statusStyle } from '../utils/statusStyle'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'
import SelectBox from '../components/ui/SelectBox.vue'
import PcbEstimatePrintModal from '../components/pcb/PcbEstimatePrintModal.vue'
import PartnerQuoteModal from '../components/bom/PartnerQuoteModal.vue'
import PcbOrderModal from '../components/pcb/PcbOrderModal.vue'
import type { PcbOrderSubmit } from '../components/pcb/PcbOrderModal.vue'
import { uploadBomFile, getBomFileDownloadUrl } from '../services/uploadService'
import type { PcbCartDetail } from '../types/pcbCart'
import type { Partner } from '../types/bom'
import type { PcbPartnerOrderDoc } from '../types/pcbPartnerOrderDoc'
import { partnerLabelOf, orderPriceText } from '../types/pcbPartnerOrderDoc'
import { moneyWithSub } from '../utils/currency'
import { SPEC_ROWS, rowValue, isRowVisible, resolveCompanyName, resolveFileName } from '../types/pcbCart'

const route = useRoute()
const router = useRouter()
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const samplepcbUrl = import.meta.env.VITE_SAMPLEPCB_URL

const { showToast } = useToast()

const itId = route.params.itId as string
const loading = ref(false)
const error = ref<string | null>(null)
const detail = ref<PcbCartDetail | null>(null)
const estimateModalOpen = ref(false)
const partnerModalOpen = ref(false)
const partnerSubmitting = ref(false)

// 협력사 견적 현황
interface PcbPartnerOrderRow {
  id: number
  partnerMbNo: number
  partnerCompanyName: string | null
  partnerName: string | null
  status: string
  isSelectPartner: number
  price: number | null
  currency?: string
  priceOriginal?: number | null
  exchangeRate?: number | null
  // 부화폐(위안화) — 견적행 박제값 + 협력사 설정값(partnerSubCurrency)
  subCurrency?: string | null
  subPriceOriginal?: number | null
  subExchangeRate?: number | null
  partnerSubCurrency?: string | null
  memo: string | null
  // 예상 배송일 — 견적요청 제시 기준값 / 협력사 회신값 (백엔드 Date → moment 포맷)
  suggestedDeliveryDate?: string | null
  quotedDeliveryDate?: string | null
  writeDate: string
  modifyDate: string | null
  files?: { id: number; uploadFileName: string; originFileName: string; pathToken: string; size: number; fileType: string | null }[]
}
const partnerOrders = ref<PcbPartnerOrderRow[]>([])
const assignedMbNos = computed(() => partnerOrders.value.map(o => o.partnerMbNo))
const hasSelectedPartner = computed(() => partnerOrders.value.some(o => o.isSelectPartner === 1))

// === 예상 배송일 — 선정 판단 신호 (표시·비교 전용, 자동추천엔 미반영) ===
const fmtDate = (d?: string | null): string | null => (d ? moment(d).format('YYYY-MM-DD') : null)
// 회신값 우선, 없으면 제시 기준값 (YYYY-MM-DD)
const effectiveDate = (po: PcbPartnerOrderRow): string | null => fmtDate(po.quotedDeliveryDate) ?? fmtDate(po.suggestedDeliveryDate)
// 협력사가 제시 기준과 다른 배송일을 회신했는지
const dateChanged = (po: PcbPartnerOrderRow): boolean => {
  const s = fmtDate(po.suggestedDeliveryDate), q = fmtDate(po.quotedDeliveryDate)
  return !!s && !!q && s !== q
}
// 제시 대비 ± 일수 (양수=늦어짐)
const dateDiffDays = (po: PcbPartnerOrderRow): number =>
  moment(fmtDate(po.quotedDeliveryDate)).diff(moment(fmtDate(po.suggestedDeliveryDate)), 'days')
// 이미 지난 예상 배송일 (발주 지연 등으로 신뢰도 낮음 — 경고 표시)
const isPastDate = (po: PcbPartnerOrderRow): boolean => {
  const q = fmtDate(po.quotedDeliveryDate)
  return !!q && moment(q).isBefore(moment().startOf('day'))
}
// 가장 빠른 배송일 배지 — 협력사가 실제 회신한(quotedDeliveryDate) 값들 중 최이른. 회신 2건 이상 & 값이 갈릴 때만.
const repliedDates = computed(() => partnerOrders.value.map(p => fmtDate(p.quotedDeliveryDate)).filter((d): d is string => !!d))
const earliestDate = computed(() => (repliedDates.value.length ? repliedDates.value.slice().sort()[0] : null))
const isEarliestDate = (po: PcbPartnerOrderRow): boolean =>
  !!fmtDate(po.quotedDeliveryDate) && earliestDate.value != null && fmtDate(po.quotedDeliveryDate) === earliestDate.value
  && repliedDates.value.length > 1 && new Set(repliedDates.value).size > 1

// 견적요청 모달에 제시할 기본 예상 배송일 — 고객 견적의 예상 배송일(detail.eta)을 날짜로 파싱, 실패 시 오늘+표준일
const DEFAULT_LEAD_DAYS = 7
const defaultDeliveryDate = computed(() => {
  const eta = detail.value?.eta
  if (eta) {
    const m = moment(eta, ['YYYY-MM-DD', 'YYYY.MM.DD', 'YYYY/MM/DD', 'YYYYMMDD'], true)
    if (m.isValid()) return m.format('YYYY-MM-DD')
  }
  return moment().add(DEFAULT_LEAD_DAYS, 'days').format('YYYY-MM-DD')
})

// 견적완료인데 선정 협력사가 없으면 직접 처리(직접 가격설정 또는 수동 완료) 건
const isDirectProcessed = computed(() => detail.value?.it24 === '견적완료' && !hasSelectedPartner.value)

// 협력사 최종 선정
const selectModalOpen = ref(false)
const selectTarget = ref<PcbPartnerOrderRow | null>(null)
const sellPriceInput = ref('')
const marginInput = ref('')
const exchangeRateInput = ref('')
const selecting = ref(false)

const partnerLabel = (po: PcbPartnerOrderRow) =>
  po.partnerCompanyName || po.partnerName || String(po.partnerMbNo)

// 협력사 견적가 — 주화폐 정본(USD$/KRW원) + 부화폐(위안화) 병기
const partnerPriceText = (po: PcbPartnerOrderRow) =>
  moneyWithSub(po.currency, po.priceOriginal, po.price, po.subCurrency, po.subPriceOriginal)

// 선정 모달: 외화(USD/CNY) 견적이면 환율 입력(결제통화→KRW) → 협력사 원가의 KRW 환산
const selectCcy = computed<string>(() => selectTarget.value?.currency || 'KRW')
const selectIsNonKrw = computed(() => selectCcy.value !== 'KRW')
const selectConvertedKrw = computed(() => {
  if (!selectIsNonKrw.value || selectTarget.value?.priceOriginal == null) return null
  const rate = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
  if (!rate) return null
  return Math.round(selectTarget.value.priceOriginal * rate)
})
const formatRateInput = () => {
  const num = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
  exchangeRateInput.value = num > 0 ? num.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''
}

// 원가(마진 기준값): KRW=견적가, 외화=환산 견적가(환율 입력 후). 마진율↔판매가 양방향 환산의 기준.
const selectBaseCost = computed<number | null>(() => {
  if (!selectTarget.value) return null
  if (selectIsNonKrw.value) return selectConvertedKrw.value
  return selectTarget.value.price ?? null
})
// 마진율 → 판매가 (원 단위 반올림). 마진 비었으면 판매가 유지.
const syncSellFromMargin = () => {
  const base = selectBaseCost.value
  if (base == null || base <= 0) return
  const m = parseFloat(marginInput.value.replace(/[^0-9.\-]/g, ''))
  if (isNaN(m)) return
  sellPriceInput.value = Math.round(base * (1 + m / 100)).toLocaleString('ko-KR')
}
// 판매가 → 적용 마진율 역산 (소수 1자리). 프로그램적 set은 input 이벤트를 안 일으켜 핑퐁 없음.
const syncMarginFromSell = () => {
  const base = selectBaseCost.value
  if (base == null || base <= 0) { marginInput.value = ''; return }
  const sell = Number(sellPriceInput.value.replace(/[^0-9]/g, ''))
  if (!sell) { marginInput.value = ''; return }
  marginInput.value = String(Math.round((sell / base - 1) * 1000) / 10)
}
const formatMarginInput = () => {
  const m = parseFloat(marginInput.value.replace(/[^0-9.\-]/g, ''))
  marginInput.value = isNaN(m) ? '' : String(Math.round(m * 10) / 10)
}
// 외화: 환율 변경으로 환산 견적가가 바뀌면 마진율 기준으로 판매가 재계산
watch(selectConvertedKrw, () => {
  if (selectModalOpen.value && marginInput.value.trim() !== '') syncSellFromMargin()
})
const fetchExchangeRate = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/rate?from=${selectCcy.value}&to=KRW`)
    const json: { result: boolean; data?: number } = await res.json()
    if (json.result && json.data != null) {
      exchangeRateInput.value = Number(json.data).toLocaleString('en-US', { maximumFractionDigits: 2 })
    }
  } catch { /* prefill 실패는 무시 — 수동 입력 */ }
}

const openSelectModal = (po: PcbPartnerOrderRow) => {
  selectTarget.value = po
  marginInput.value = ''
  if (po.currency && po.currency !== 'KRW') {
    // 외화 견적: 환율 자동조회 prefill → 관리자 확정. 판매가는 환산가+마진으로 직접 입력.
    exchangeRateInput.value = ''
    sellPriceInput.value = ''
    fetchExchangeRate()
  } else {
    sellPriceInput.value = po.price != null ? po.price.toLocaleString('ko-KR') : ''
    syncMarginFromSell() // 판매가=견적가 프리필 → 마진율 0% 표시
  }
  selectModalOpen.value = true
}

const formatSellPriceInput = () => {
  const num = Number(sellPriceInput.value.replace(/[^0-9]/g, ''))
  sellPriceInput.value = num > 0 ? num.toLocaleString('ko-KR') : ''
}

const confirmSelect = async () => {
  if (!selectTarget.value) return
  const sellPrice = Number(sellPriceInput.value.replace(/[^0-9]/g, ''))
  if (!sellPrice) {
    showToast('판매가를 입력해주세요.', 'error')
    return
  }
  let exchangeRate: number | undefined
  if (selectIsNonKrw.value) {
    exchangeRate = parseFloat(exchangeRateInput.value.replace(/[^0-9.]/g, ''))
    if (!exchangeRate || exchangeRate <= 0) {
      showToast('외화 협력사 선정에는 환율을 입력해야 합니다.', 'error')
      return
    }
  }
  if (selecting.value) return
  selecting.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/${selectTarget.value.id}/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sellPrice, ...(exchangeRate ? { exchangeRate } : {}) }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '협력사 선정에 실패했습니다.', 'error')
      return
    }
    showToast(`${partnerLabel(selectTarget.value)} 선정 완료 — 판매가 ${sellPrice.toLocaleString('ko-KR')}원 반영`, 'success')
    selectModalOpen.value = false
    selectTarget.value = null
    fetchPartnerOrders()
    fetchDetail()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '협력사 선정에 실패했습니다.', 'error')
  } finally {
    selecting.value = false
  }
}

const unselectPartner = async (po: PcbPartnerOrderRow) => {
  if (!confirm(`${partnerLabel(po)} 선정을 취소합니다.\n판매가가 선정 이전 값으로 원복되고, 협력사들은 견적 단계로 돌아갑니다.`)) return
  if (selecting.value) return
  selecting.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/${po.id}/unselect`, {
      method: 'POST',
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '선정 취소에 실패했습니다.', 'error')
      return
    }
    showToast(json.message || '선정이 취소되었습니다.', 'success')
    fetchPartnerOrders()
    fetchDetail()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '선정 취소에 실패했습니다.', 'error')
  } finally {
    selecting.value = false
  }
}

// 직접 가격설정 — 협력사 견적요청 없이 관리자가 판매가를 바로 책정 (선정과 동일 전파, 스냅샷 없음)
const directPriceModalOpen = ref(false)
const directPriceInput = ref('')
const directPricing = ref(false)

const openDirectPriceModal = () => {
  const current = detail.value?.priceSummary?.sellPrice ?? 0
  directPriceInput.value = current > 0 ? current.toLocaleString('ko-KR') : ''
  directPriceModalOpen.value = true
}

const formatDirectPriceInput = () => {
  const num = Number(directPriceInput.value.replace(/[^0-9]/g, ''))
  directPriceInput.value = num > 0 ? num.toLocaleString('ko-KR') : ''
}

const confirmDirectPrice = async () => {
  const sellPrice = Number(directPriceInput.value.replace(/[^0-9]/g, ''))
  if (!sellPrice) {
    showToast('판매가를 입력해주세요.', 'error')
    return
  }
  if (directPricing.value) return
  directPricing.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/byItId/${encodeURIComponent(itId)}/sellPrice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sellPrice }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '판매가 설정에 실패했습니다.', 'error')
      return
    }
    showToast(`판매가 ${sellPrice.toLocaleString('ko-KR')}원 반영 — 견적상태 '견적완료' 전환`, 'success')
    directPriceModalOpen.value = false
    fetchDetail()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '판매가 설정에 실패했습니다.', 'error')
  } finally {
    directPricing.value = false
  }
}

// PCB 발주 (협력사 발주서 — RFQ 행 또는 임의 협력사 직접 발주, 같은 협력사 재발주 시 갱신)
const orderDocs = ref<PcbPartnerOrderDoc[]>([])
const orderModalOpen = ref(false)
const orderTarget = ref<PcbPartnerOrderRow | null>(null)
const orderModalCurrency = ref<string>('KRW') // 발주 결제통화 'KRW'|'USD'|'CNY' (관리자↔협력사 링크)
const orderModalSubCurrency = ref<string>('') // 입력통화(결제통화와 다르면 발주 모달 입력 토글 노출)
const ordering = ref(false)

// 발주 대상 통화 결정 — 직접 발주(PHP 목록엔 통화 없음)는 단건 조회 (결제통화 + 입력통화)
const resolveOrderCurrency = async (mbNo: number) => {
  try {
    const [curRes, subRes] = await Promise.all([
      authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerCurrencies`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mbNos: [mbNo] }),
      }),
      authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/partnerSubCurrencies`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mbNos: [mbNo] }),
      }),
    ])
    const curJson: { result: boolean; data?: Record<number, string> } = await curRes.json()
    orderModalCurrency.value = curJson.result && curJson.data?.[mbNo] ? String(curJson.data[mbNo]) : 'KRW'
    const subJson: { result: boolean; data?: Record<number, string> } = await subRes.json()
    orderModalSubCurrency.value = subJson.result && subJson.data?.[mbNo] ? String(subJson.data[mbNo]) : ''
  } catch {
    orderModalCurrency.value = 'KRW'
    orderModalSubCurrency.value = ''
  }
}

const orderDocOf = (mbNo: number) => orderDocs.value.find(d => d.mbNo === mbNo) ?? null

const fetchOrderDocs = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/byItId/${encodeURIComponent(itId)}`)
    const json: { result: boolean; data?: PcbPartnerOrderDoc[] } = await res.json()
    orderDocs.value = json.result && Array.isArray(json.data) ? json.data : []
  } catch {
    orderDocs.value = []
  }
}

// 직접 발주 — RFQ 무관 임의 협력사 선택 (협력사 변경 = 기존 발주 취소 후 새 협력사 발주)
const directPartners = ref<Partner[]>([])
const directOrderMbNo = ref('')

const fetchDirectPartners = async () => {
  try {
    const res = await fetch(`${samplepcbUrl}/api/partner?w=rpl`, { method: 'GET', credentials: 'include' })
    const json: { result: boolean; data?: Partner[] } = await res.json()
    directPartners.value = json.result && Array.isArray(json.data) ? json.data : []
  } catch {
    directPartners.value = []
  }
}

const directPartnerOptions = computed(() =>
  directPartners.value.map(p => ({ value: p.mb_no, label: p.mb_2 || p.mb_name || p.mb_no })),
)

const openDirectOrderModal = async () => {
  if (!directOrderMbNo.value) return
  orderTarget.value = null
  // 통화(결제/입력)가 정해진 뒤에 모달을 연다 — 먼저 열면 모달이 KRW로 오인해 환율칸을 안 띄운다
  await resolveOrderCurrency(Number(directOrderMbNo.value))
  orderModalOpen.value = true
}

// 발주 모달 대상 — RFQ 행(orderTarget) 우선, 없으면 직접 발주 선택(directOrderMbNo)
const orderMbNo = computed(() =>
  orderTarget.value?.partnerMbNo ?? (directOrderMbNo.value ? Number(directOrderMbNo.value) : null))
const orderLabel = computed(() => {
  if (orderTarget.value) return partnerLabel(orderTarget.value)
  const p = directPartners.value.find(p => p.mb_no === directOrderMbNo.value)
  return p ? (p.mb_2 || p.mb_name || p.mb_no) : ''
})

const orderModalInitial = computed(() => {
  if (orderMbNo.value == null) return null
  const doc = orderDocOf(orderMbNo.value)
  if (!doc) return null
  return {
    orderPrice: doc.orderPrice,
    orderPriceOriginal: doc.orderPriceOriginal,
    exchangeRate: doc.orderExchangeRate,
    orderSubCurrency: doc.orderSubCurrency,
    orderSubPriceOriginal: doc.orderSubPriceOriginal,
    paymentTerms: doc.paymentTerms,
    remitted: doc.remittedAt != null,
    deliveryDate: doc.deliveryDate ? moment(doc.deliveryDate).format('YYYY-MM-DD') : null,
    memo: doc.memo,
    destinationCountry: doc.destinationCountry,
  }
})

// 발주 모달 협력사 견적가 참고값 — 외화면 결제통화 원본
const orderQuotePrice = computed(() => {
  if (!orderTarget.value) return null
  return orderModalCurrency.value !== 'KRW'
    ? orderTarget.value.priceOriginal ?? null
    : orderTarget.value.price ?? null
})

const openOrderModal = (po: PcbPartnerOrderRow) => {
  orderTarget.value = po
  orderModalCurrency.value = po.currency || 'KRW'
  orderModalSubCurrency.value = po.partnerSubCurrency || ''
  orderModalOpen.value = true
}

const submitOrder = async (payload: PcbOrderSubmit) => {
  if (orderMbNo.value == null || ordering.value) return
  ordering.value = true
  try {
    let files: { uploadFileName: string; originFileName: string; pathToken: string; size: number }[] | null = null
    if (payload.file) {
      const uploadJson = await uploadBomFile(payload.file)
      if (!uploadJson.result || !uploadJson.data?.length) {
        showToast('첨부파일 업로드에 실패했습니다.', 'error')
        return
      }
      files = uploadJson.data
    }
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId,
        mbNo: orderMbNo.value,
        orderPrice: payload.orderPrice,
        ...(payload.exchangeRate ? { exchangeRate: payload.exchangeRate } : {}),
        ...(payload.subCurrency ? { subCurrency: payload.subCurrency, subPriceOriginal: payload.subPriceOriginal, subExchangeRate: payload.subExchangeRate } : {}),
        paymentTerms: payload.paymentTerms || null,
        remittedAt: payload.remitted ? new Date().toISOString() : null,
        deliveryDate: payload.deliveryDate || null,
        memo: payload.memo,
        ...(payload.destinationCountry ? { destinationCountry: payload.destinationCountry } : {}),
        ...(files ? { files } : {}), // 파일 미선택 시 기존 첨부 유지
      }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || 'PCB 발주에 실패했습니다.', 'error')
      return
    }
    const priceText = moneyWithSub(orderModalCurrency.value, payload.orderPrice, payload.orderPrice, payload.subCurrency, payload.subPriceOriginal)
    showToast(`${orderLabel.value} 발주 완료 — 발주가 ${priceText}`, 'success')
    orderModalOpen.value = false
    orderTarget.value = null
    directOrderMbNo.value = ''
    fetchOrderDocs()
  } catch (e) {
    showToast(e instanceof Error ? e.message : 'PCB 발주에 실패했습니다.', 'error')
  } finally {
    ordering.value = false
  }
}

// 발주 취소 — 판매가/선정 상태는 건드리지 않음 (협력사 변경: 취소 후 새 협력사 발주)
const cancelingOrderDoc = ref(false)
const cancelOrderDoc = async (doc: PcbPartnerOrderDoc) => {
  const shipWarn = doc.shipmentCount > 0 ? `\n진행 중인 선적 ${doc.shipmentCount}건(첨부 포함)도 함께 삭제됩니다.` : ''
  if (!confirm(`${partnerLabelOf(doc)} 발주를 취소합니다.${shipWarn}\n판매가/선정 상태는 변경되지 않습니다. 되돌릴 수 없습니다.`)) return
  if (cancelingOrderDoc.value) return
  cancelingOrderDoc.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrderDocs/${doc.id}`, { method: 'DELETE' })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '발주 취소에 실패했습니다.', 'error')
      return
    }
    showToast(`${partnerLabelOf(doc)} 발주를 취소했습니다.`, 'success')
    fetchOrderDocs()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '발주 취소에 실패했습니다.', 'error')
  } finally {
    cancelingOrderDoc.value = false
  }
}

const fetchDetail = async () => {
  loading.value = true
  error.value = null
  try {
    const res = await authFetch(`${searchServerUrl}/api/g5ShopCarts/byItId/${encodeURIComponent(itId)}`)
    const json: { result: boolean; data: PcbCartDetail | null; message?: string } = await res.json()
    if (!json.result || !json.data) {
      error.value = json.message || '데이터를 찾을 수 없습니다.'
      return
    }
    detail.value = json.data
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

// 협력사 배정/견적 현황 조회
const fetchPartnerOrders = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/byItId/${encodeURIComponent(itId)}`)
    const json: { result: boolean; data?: PcbPartnerOrderRow[] } = await res.json()
    partnerOrders.value = json.result && Array.isArray(json.data) ? json.data : []
  } catch {
    partnerOrders.value = []
  }
}

onMounted(() => {
  fetchDetail()
  fetchPartnerOrders()
  fetchOrderDocs()
  fetchDirectPartners()
})

// 견적상태(it_24) 변경 — 견적접수/견적확인중/견적완료
const ESTIMATE_STATUS_OPTIONS = ['견적접수', '견적확인중', '견적완료']
const estimateStatusUpdating = ref(false)

const estimateStatusOptions = computed(() => {
  const options = ESTIMATE_STATUS_OPTIONS.map(s => ({ value: s, label: s }))
  const current = detail.value?.it24
  if (current && !ESTIMATE_STATUS_OPTIONS.includes(current)) {
    options.unshift({ value: current, label: current })
  }
  return options
})

const changeEstimateStatus = async (status: string) => {
  if (!detail.value || estimateStatusUpdating.value || status === detail.value.it24) return
  const prev = detail.value.it24
  estimateStatusUpdating.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/g5ShopCarts/byItId/${encodeURIComponent(itId)}/estimateStatus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      detail.value.it24 = prev
      showToast(json.message || '견적상태 변경에 실패했습니다.', 'error')
      return
    }
    detail.value.it24 = status
    showToast(`견적상태가 '${status}' 로 변경되었습니다.`, 'success')
  } catch (e) {
    detail.value.it24 = prev
    showToast(e instanceof Error ? e.message : '견적상태 변경에 실패했습니다.', 'error')
  } finally {
    estimateStatusUpdating.value = false
  }
}

// 협력사 견적요청 — 기존 배정 조회 후 모달 오픈
const openPartnerModal = async () => {
  await fetchPartnerOrders()
  partnerModalOpen.value = true
}

// 협력사 견적요청 제출: xpse 등록(diff) → 신규 추가된 협력사에게만 레거시 메일 발송
const handlePartnerQuoteSubmit = async (partners: Partner[], suggestedDeliveryDate: string | null) => {
  if (partnerSubmitting.value) return
  partnerSubmitting.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/spPcbPartnerOrders/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itId,
        partnerMbNoList: partners.map(p => Number(p.mb_no)),
        suggestedDeliveryDate,
      }),
    })
    const json: {
      result: boolean
      message?: string
      data?: { addedMbNoList?: number[] }
    } = await res.json()
    if (!json.result) {
      showToast(json.message || '협력사 견적요청에 실패했습니다.', 'error')
      return
    }

    const added = json.data?.addedMbNoList ?? []
    let mailNote = ''
    if (added.length > 0) {
      try {
        const mailRes = await fetch(`${samplepcbUrl}/api/partner?w=sendPcbEstimateMail`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itId, partnerMbNoList: added }),
        })
        const mailJson: { result: boolean; data?: number[] } = await mailRes.json()
        mailNote = mailJson.result
          ? ` (메일 ${Array.isArray(mailJson.data) ? mailJson.data.length : added.length}건 발송)`
          : ' (메일 발송 실패)'
      } catch {
        mailNote = ' (메일 발송 실패)'
      }
    }
    showToast(`협력사 견적요청 완료${mailNote}`, 'success')
    partnerModalOpen.value = false
    fetchPartnerOrders()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '협력사 견적요청에 실패했습니다.', 'error')
  } finally {
    partnerSubmitting.value = false
  }
}

const companyName = computed(() => detail.value ? resolveCompanyName(detail.value) : '')
const memberName = computed(() => detail.value?.itMemberName || detail.value?.name || '')
const memberTel = computed(() => detail.value?.itMemberTel || detail.value?.phone || '')
const memberMail = computed(() => detail.value?.itMemberMail || detail.value?.email || '')
const fileName = computed(() => resolveFileName(detail.value?.file))
const orderNumber = computed(() => detail.value ? 'Q' + detail.value.itId : '')

const writeDate = computed(() =>
  detail.value?.writeDate ? moment(detail.value.writeDate).format('YYYY-MM-DD HH:mm') : ''
)
const ctTime = computed(() =>
  detail.value?.ctTime ? moment(detail.value.ctTime).format('YYYY-MM-DD HH:mm') : ''
)

const formatPrice = (price: number | undefined | null) => (price ?? 0).toLocaleString('ko-KR')

const qtyDisplay = computed(() => {
  const d = detail.value
  if (!d) return ''
  if (d.mqty) return `${d.mqty} / ${d.qty || ''}`
  return d.qty || ''
})

// PCB 스펙 — 요청사항(colspan)은 따로 분리
const visibleSpecRows = computed(() => {
  const d = detail.value
  if (!d) return []
  return SPEC_ROWS.filter(r => !r.colspan && isRowVisible(r, d))
})

const requestRow = computed(() => {
  const d = detail.value
  if (!d) return null
  const row = SPEC_ROWS.find(r => r.colspan && isRowVisible(r, d))
  if (!row) return null
  return { label: row.label, value: rowValue(row, d) }
})
</script>

<template>
  <div class="p-6">
    <div style="max-width: 1200px">
    <!-- 헤더 -->
    <div class="mb-6 flex items-center gap-3">
      <button
        @click="router.back()"
        class="cursor-pointer rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </button>
      <h1 class="text-base font-bold text-gray-900 dark:text-white">PCB 검토 상세</h1>
      <span v-if="orderNumber" class="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-700 dark:text-gray-300">
        견적번호 {{ orderNumber }}
      </span>
      <SelectBox
        v-if="detail"
        :model-value="detail.it24 || ''"
        :options="estimateStatusOptions"
        :disabled="estimateStatusUpdating"
        placeholder="견적상태"
        auto-width
        @update:model-value="changeEstimateStatus"
      />
      <div class="ml-auto flex items-center gap-2">
        <button
          v-if="detail"
          @click="openDirectPriceModal"
          :disabled="hasSelectedPartner"
          :title="hasSelectedPartner ? '선정된 협력사가 있습니다. 선정 취소 후 변경하세요.' : '협력사 견적요청 없이 판매가를 직접 책정합니다.'"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors border-amber-200 bg-amber-50 text-amber-600 hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400 dark:hover:bg-amber-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 6h.008v.008H6V6z" />
          </svg>
          직접 가격설정
        </button>
        <button
          v-if="detail"
          @click="openPartnerModal"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
          </svg>
          협력사 견적요청
        </button>
        <button
          v-if="detail"
          @click="estimateModalOpen = true"
          class="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
        >
          <svg class="inline w-3.5 h-3.5 mr-1 -mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
          </svg>
          견적서
        </button>
      </div>
    </div>

    <div v-if="loading" class="py-12 text-center text-gray-400">로딩 중...</div>
    <div v-else-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
      {{ error }}
    </div>

    <template v-else-if="detail">
      <!-- 메타 카드 (가로 정보) -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <div class="grid gap-4" style="grid-template-columns: repeat(5, 1fr)">
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">견적번호</div>
            <div class="mt-1 text-sm font-medium text-gray-900 dark:text-white">{{ orderNumber || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">견적일자</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ writeDate || '-' }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">견적상태</div>
            <div class="mt-1 flex items-center gap-1.5 text-sm text-gray-900 dark:text-white">
              <span>{{ detail.it24 || '-' }}</span>
              <span
                v-if="isDirectProcessed"
                class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                title="협력사 선정 없이 완료 처리된 견적입니다."
              >직접 처리</span>
            </div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">카트 ID</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ detail.ctId }}</div>
          </div>
          <div>
            <div class="text-xs text-gray-500 dark:text-gray-400">등록수량</div>
            <div class="mt-1 text-sm text-gray-900 dark:text-white">{{ qtyDisplay || '-' }}</div>
          </div>
        </div>
      </div>

      <!-- 주문자 / 배송·파일 / 가격 요약 -->
      <div class="mb-4 grid gap-4" style="grid-template-columns: 1fr 1fr 1fr">
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">주문자</h2>
          <dl class="space-y-1.5 text-sm">
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">회사명</dt><dd class="text-gray-900 dark:text-gray-100">{{ companyName || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">이름</dt><dd class="text-gray-900 dark:text-gray-100">{{ memberName || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">연락처</dt><dd class="text-gray-900 dark:text-gray-100">{{ memberTel || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-20 text-gray-500 dark:text-gray-400">이메일</dt><dd class="text-gray-900 dark:text-gray-100">{{ memberMail || '-' }}</dd></div>
          </dl>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">배송·파일</h2>
          <dl class="space-y-1.5 text-sm">
            <div class="flex gap-3"><dt class="w-24 text-gray-500 dark:text-gray-400">예상 배송일</dt><dd class="text-gray-900 dark:text-gray-100">{{ detail.eta || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-24 text-gray-500 dark:text-gray-400">파일명</dt><dd class="text-gray-900 dark:text-gray-100" style="word-break: break-all">{{ fileName || '-' }}</dd></div>
            <div class="flex gap-3"><dt class="w-24 text-gray-500 dark:text-gray-400">카트 등록일</dt><dd class="text-gray-900 dark:text-gray-100">{{ ctTime || '-' }}</dd></div>
          </dl>
        </div>
        <div class="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h2 class="mb-3 text-sm font-bold text-gray-900 dark:text-white">가격 요약</h2>
          <dl class="space-y-1.5 text-sm">
            <div class="flex justify-between"><dt class="text-gray-500 dark:text-gray-400">공급가합계</dt><dd class="tabular-nums text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.sellPrice) }} 원</dd></div>
            <div class="flex justify-between"><dt class="text-gray-500 dark:text-gray-400">부가가치세 (10%)</dt><dd class="tabular-nums text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.vatPrice) }} 원</dd></div>
            <div class="flex justify-between"><dt class="text-gray-500 dark:text-gray-400">배송비</dt><dd class="tabular-nums text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.sendCost) }} 원</dd></div>
            <div class="flex justify-between border-t border-gray-200 pt-2 dark:border-gray-700">
              <dt class="font-bold text-gray-900 dark:text-white">총합계</dt>
              <dd class="tabular-nums font-bold text-gray-900 dark:text-white">{{ formatPrice(detail.priceSummary?.totalPrice) }} 원</dd>
            </div>
          </dl>
        </div>
      </div>

      <!-- 협력사 견적 현황 -->
      <div v-if="partnerOrders.length > 0" class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <h2 class="border-b border-gray-200 px-4 py-3 text-sm font-bold text-gray-900 dark:border-gray-700 dark:text-white">
          협력사 견적 현황 ({{ partnerOrders.length }})
        </h2>
        <table class="w-full text-sm text-left">
          <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
            <tr>
              <th class="px-4 py-2 font-medium w-40">협력사</th>
              <th class="px-4 py-2 font-medium w-32">상태</th>
              <th class="px-4 py-2 font-medium text-right w-32">견적가</th>
              <th class="px-4 py-2 font-medium w-60">예상 배송일</th>
              <th class="px-4 py-2 font-medium w-28">접수일</th>
              <th class="px-4 py-2 font-medium w-28">견적일</th>
              <th class="px-4 py-2 font-medium w-24 text-center">선정</th>
            </tr>
          </thead>
          <tbody
            v-for="po in partnerOrders"
            :key="po.id"
            class="border-b border-gray-100 last:border-0 dark:border-gray-700"
            :class="po.isSelectPartner === 1 ? 'bg-emerald-50/60 dark:bg-emerald-500/[0.06]' : ''"
          >
            <tr>
              <td class="px-4 pt-2 pb-1 align-top text-gray-900 dark:text-white">{{ po.partnerCompanyName || po.partnerName || po.partnerMbNo }}</td>
              <td class="px-4 pt-2 pb-1 align-top">
                <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(po.status)">
                  {{ po.status }}
                </span>
              </td>
              <td class="px-4 pt-2 pb-1 align-top text-right tabular-nums text-gray-900 dark:text-white">
                <span>{{ partnerPriceText(po) }}</span>
                <span v-if="po.currency === 'USD'" class="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">USD</span>
                <span v-if="po.subCurrency === 'CNY'" class="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">CNY</span>
              </td>
              <td class="px-4 pt-2 pb-1 align-top text-gray-700 dark:text-gray-300">
                <template v-if="effectiveDate(po) != null">
                  <span class="tabular-nums" :class="isPastDate(po) ? 'text-gray-400 line-through' : ''">{{ effectiveDate(po) }}</span>
                  <span v-if="isPastDate(po)" class="ml-1" title="이미 지난 예상일 — 발주 지연 등으로 신뢰도 낮음">⚠️</span>
                  <span v-if="isEarliestDate(po)" class="ml-1 rounded bg-sky-100 px-1 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">가장 빠름</span>
                  <span v-if="dateChanged(po)" class="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" title="협력사가 관리자 납기 요청일과 다른 예상 배송일로 회신">변경됨</span>
                  <div v-if="dateChanged(po)" class="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                    요청 {{ fmtDate(po.suggestedDeliveryDate) }} → 회신 {{ fmtDate(po.quotedDeliveryDate) }} ({{ dateDiffDays(po) > 0 ? '+' : '' }}{{ dateDiffDays(po) }}일)
                  </div>
                  <div v-else-if="!po.quotedDeliveryDate && po.suggestedDeliveryDate" class="mt-0.5 text-[11px] text-gray-400">요청 {{ fmtDate(po.suggestedDeliveryDate) }} · 미회신</div>
                </template>
                <span v-else class="text-gray-400">-</span>
              </td>
              <td class="px-4 pt-2 pb-1 align-top text-gray-500 dark:text-gray-400">{{ po.writeDate ? moment(po.writeDate).format('YYYY-MM-DD') : '-' }}</td>
              <td class="px-4 pt-2 pb-1 align-top text-gray-500 dark:text-gray-400">{{ po.modifyDate ? moment(po.modifyDate).format('YYYY-MM-DD') : '-' }}</td>
              <td class="px-4 pt-2 pb-1 align-top text-center">
                <div v-if="po.isSelectPartner === 1" class="flex flex-col items-center gap-1">
                  <span class="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                    <svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                    선정
                  </span>
                  <button
                    v-if="!orderDocOf(po.partnerMbNo)"
                    @click="openOrderModal(po)"
                    class="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
                  >
                    발주
                  </button>
                  <template v-else>
                    <span class="inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400">
                      발주됨
                    </span>
                    <button
                      @click="openOrderModal(po)"
                      class="cursor-pointer text-[11px] text-gray-400 underline hover:text-indigo-500 dark:hover:text-indigo-400"
                    >
                      발주 수정
                    </button>
                  </template>
                  <button
                    @click="unselectPartner(po)"
                    class="cursor-pointer text-[11px] text-gray-400 underline hover:text-red-500 dark:hover:text-red-400"
                  >
                    선정 취소
                  </button>
                </div>
                <div v-else class="flex flex-col items-center gap-1">
                  <button
                    v-if="!hasSelectedPartner"
                    @click="openSelectModal(po)"
                    class="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20"
                  >
                    선정
                  </button>
                  <button
                    v-if="!orderDocOf(po.partnerMbNo)"
                    @click="openOrderModal(po)"
                    class="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
                  >
                    발주
                  </button>
                  <template v-else>
                    <span class="inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400">
                      발주됨
                    </span>
                    <button
                      @click="openOrderModal(po)"
                      class="cursor-pointer text-[11px] text-gray-400 underline hover:text-indigo-500 dark:hover:text-indigo-400"
                    >
                      발주 수정
                    </button>
                  </template>
                </div>
              </td>
            </tr>
            <tr v-if="po.memo || (po.files && po.files.length)">
              <td :colspan="7" class="px-4 pb-2.5 pt-0">
                <div class="flex flex-wrap items-start gap-x-6 gap-y-1 pl-2 text-xs">
                  <div v-if="po.memo" class="text-gray-600 dark:text-gray-300" style="word-break: break-word">
                    <span class="font-medium text-gray-400 dark:text-gray-500">메모</span> {{ po.memo }}
                  </div>
                  <div v-if="po.files && po.files.length" class="flex flex-wrap items-center gap-x-2 text-gray-600 dark:text-gray-300">
                    <span class="font-medium text-gray-400 dark:text-gray-500">견적서</span>
                    <a
                      v-for="f in po.files"
                      :key="f.id"
                      :href="getBomFileDownloadUrl(f.pathToken)"
                      class="text-indigo-600 hover:underline dark:text-indigo-400"
                      style="word-break: break-all"
                      target="_blank"
                      rel="noopener"
                    >{{ f.originFileName }}</a>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- PCB 발주 현황 -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <div class="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-700">
          <h2 class="text-sm font-bold text-gray-900 dark:text-white m-0">
            PCB 발주 현황 ({{ orderDocs.length }})
          </h2>
          <div class="flex items-center gap-2">
            <SelectBox
              :model-value="directOrderMbNo"
              :options="directPartnerOptions"
              placeholder="협력사 선택"
              auto-width
              @update:model-value="directOrderMbNo = $event"
            />
            <button
              @click="openDirectOrderModal"
              :disabled="!directOrderMbNo"
              title="RFQ 없이 임의 협력사에 직접 발주합니다. 판매가/선정 상태에는 영향이 없습니다."
              class="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/20"
            >
              직접 발주
            </button>
          </div>
        </div>
        <table class="w-full text-sm text-left">
          <thead class="bg-gray-50 text-gray-600 border-b border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700">
            <tr>
              <th class="px-4 py-2 font-medium">협력사</th>
              <th class="px-4 py-2 font-medium w-28">상태</th>
              <th class="px-4 py-2 font-medium text-right w-32">발주가</th>
              <th class="px-4 py-2 font-medium w-36">결제조건</th>
              <th class="px-4 py-2 font-medium w-20 text-center">송금</th>
              <th class="px-4 py-2 font-medium w-28">납기일</th>
              <th class="px-4 py-2 font-medium w-28 text-center">선적</th>
              <th class="px-4 py-2 font-medium w-28">발주일</th>
              <th class="px-4 py-2 font-medium w-32 text-center">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-700">
            <tr v-if="orderDocs.length === 0">
              <td colspan="9" class="px-4 py-8 text-center text-gray-400">발주 내역이 없습니다.</td>
            </tr>
            <tr v-for="doc in orderDocs" :key="doc.id">
              <td class="px-4 py-2 text-gray-900 dark:text-white">{{ doc.partnerCompanyName || doc.partnerName || doc.mbNo }}</td>
              <td class="px-4 py-2">
                <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" :class="statusStyle(doc.status)">
                  {{ doc.status }}
                </span>
              </td>
              <td class="px-4 py-2 text-right tabular-nums text-gray-900 dark:text-white">
                {{ orderPriceText(doc) }}
              </td>
              <td class="px-4 py-2 text-gray-700 dark:text-gray-300">{{ doc.paymentTerms || '-' }}</td>
              <td class="px-4 py-2 text-center">
                <span v-if="doc.remittedAt" class="text-emerald-600 dark:text-emerald-400">완료</span>
                <span v-else class="text-gray-400">-</span>
              </td>
              <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ doc.deliveryDate ? moment(doc.deliveryDate).format('YYYY-MM-DD') : '-' }}</td>
              <td class="px-4 py-2 text-center text-xs">
                <span v-if="doc.shipmentCount === 0" class="text-gray-400">미시작</span>
                <span v-else-if="doc.doneCount === doc.shipmentCount" class="font-medium text-emerald-600 dark:text-emerald-400">완료</span>
                <span v-else class="text-gray-700 dark:text-gray-300">{{ doc.doneCount }}/{{ doc.shipmentCount }} 완료</span>
              </td>
              <td class="px-4 py-2 text-gray-500 dark:text-gray-400">{{ doc.writeDate ? moment(doc.writeDate).format('YYYY-MM-DD') : '-' }}</td>
              <td class="px-4 py-2 text-center">
                <div class="flex items-center justify-center gap-1">
                  <button
                    @click="router.push({ name: 'PcbPurchaseOrderDetail', params: { id: String(doc.id) } })"
                    class="cursor-pointer shrink-0 whitespace-nowrap rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-700"
                  >
                    발주서
                  </button>
                  <button
                    @click="cancelOrderDoc(doc)"
                    :disabled="cancelingOrderDoc"
                    class="cursor-pointer shrink-0 whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
                  >
                    취소
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- PCB 스펙 -->
      <div class="mb-4 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <h2 class="border-b border-gray-200 px-4 py-3 text-sm font-bold text-gray-900 dark:border-gray-700 dark:text-white">
          PCB 스펙
        </h2>
        <div class="grid gap-x-6 gap-y-2 p-4 text-sm" style="grid-template-columns: 1fr 1fr">
          <div v-if="visibleSpecRows.length === 0" style="grid-column: span 2" class="text-center text-gray-400 py-6">
            표시할 스펙이 없습니다.
          </div>
          <div
            v-for="row in visibleSpecRows"
            :key="row.label"
            class="flex gap-3 border-b border-gray-100 pb-2 dark:border-gray-800"
          >
            <dt class="shrink-0 w-28 text-gray-500 dark:text-gray-400">{{ row.label }}</dt>
            <dd class="flex-1 text-gray-900 dark:text-gray-100" style="white-space: pre-wrap; word-break: break-word">{{ rowValue(row, detail) }}</dd>
          </div>
        </div>
      </div>

      <!-- 요청사항 (긴 텍스트) -->
      <div v-if="requestRow" class="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
        <h2 class="mb-2 text-sm font-bold text-gray-900 dark:text-white">{{ requestRow.label }}</h2>
        <p class="text-sm text-gray-700 dark:text-gray-300" style="white-space: pre-wrap; word-break: break-word">{{ requestRow.value }}</p>
      </div>
    </template>

    </div>

    <!-- 견적서 인쇄 모달 -->
    <PcbEstimatePrintModal
      v-if="detail"
      :is-open="estimateModalOpen"
      :it-id="detail.itId"
      @close="estimateModalOpen = false"
    />

    <!-- 협력사 견적요청 모달 -->
    <PartnerQuoteModal
      :is-open="partnerModalOpen"
      :samplepcb-url="samplepcbUrl"
      :total-item-count="1"
      :selected-item-count="1"
      :preselected-mb-nos="assignedMbNos"
      include-master-dealers
      show-currency
      show-delivery-date
      :default-delivery-date="defaultDeliveryDate"
      @close="partnerModalOpen = false"
      @submit="handlePartnerQuoteSubmit"
    />

    <!-- PCB 발주 모달 -->
    <PcbOrderModal
      :is-open="orderModalOpen"
      :partner-label="orderLabel"
      :quote-price="orderQuotePrice"
      :settlement-currency="orderModalCurrency"
      :input-currency="orderModalSubCurrency"
      :initial="orderModalInitial"
      :submitting="ordering"
      @close="orderModalOpen = false"
      @submit="submitOrder"
    />

    <!-- 협력사 선정 모달 -->
    <div
      v-if="selectModalOpen && selectTarget"
      class="fixed inset-0 z-50 flex items-center justify-center"
      style="background: rgba(0,0,0,0.6);"
      @click.self="selectModalOpen = false"
    >
      <div class="w-[420px] max-w-[90vw] rounded-xl bg-white p-5 shadow-2xl dark:bg-[#1a1d23]">
        <h3 class="text-base font-semibold text-gray-900 dark:text-white m-0">협력사 선정</h3>
        <p class="mt-1 mb-4 text-xs text-gray-500 dark:text-gray-400 m-0">
          선정 시 판매가가 상품/카트에 반영되고 견적상태가 '견적완료'로 전환됩니다. 나머지 협력사는 '미선정' 처리됩니다.
        </p>
        <dl class="mb-4 space-y-1.5 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800">
          <div class="flex gap-3">
            <dt class="w-24 text-gray-500 dark:text-gray-400">협력사</dt>
            <dd class="font-medium text-gray-900 dark:text-white">{{ partnerLabel(selectTarget) }}</dd>
          </div>
          <div class="flex gap-3">
            <dt class="w-24 text-gray-500 dark:text-gray-400">협력사 견적가</dt>
            <dd class="tabular-nums text-gray-900 dark:text-white">
              {{ partnerPriceText(selectTarget) }}
              <span v-if="selectIsNonKrw" class="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">{{ selectCcy }}</span>
            </dd>
          </div>
          <template v-if="selectIsNonKrw">
            <div class="flex gap-3 items-center">
              <dt class="w-24 shrink-0 text-gray-500 dark:text-gray-400">적용 환율</dt>
              <dd class="flex items-center gap-1">
                <input
                  v-model="exchangeRateInput"
                  @blur="formatRateInput"
                  type="text"
                  inputmode="decimal"
                  placeholder="예: 1350"
                  class="w-28 rounded-lg border border-gray-200 bg-white px-2 py-1 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                />
                <span class="text-xs text-gray-400">{{ selectCcy }}→KRW</span>
              </dd>
            </div>
            <div class="flex gap-3">
              <dt class="w-24 shrink-0 text-gray-500 dark:text-gray-400">환산 견적가</dt>
              <dd class="tabular-nums font-medium text-gray-900 dark:text-white">
                {{ selectConvertedKrw != null ? selectConvertedKrw.toLocaleString('ko-KR') + '원' : '환율 입력 필요' }}
              </dd>
            </div>
          </template>
        </dl>
        <div class="mb-3 flex items-center gap-2">
          <label class="w-24 shrink-0 text-xs text-gray-500 dark:text-gray-400">마진율(%)</label>
          <input
            v-model="marginInput"
            @input="syncSellFromMargin"
            @blur="formatMarginInput"
            type="text"
            inputmode="decimal"
            placeholder="예: 15"
            :disabled="selectBaseCost == null"
            class="w-28 rounded-lg border border-gray-200 bg-white px-2 py-1 text-right text-sm tabular-nums text-gray-900 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
          />
          <span class="text-xs text-gray-400">원가 {{ selectBaseCost != null ? selectBaseCost.toLocaleString('ko-KR') + '원' : '환율 입력 필요' }}</span>
        </div>
        <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
          판매가(원) — {{ selectIsNonKrw ? '환산 견적가에 마진 반영' : '마진 반영 최종 견적가' }}
        </label>
        <input
          v-model="sellPriceInput"
          @input="syncMarginFromSell"
          @blur="formatSellPriceInput"
          type="text"
          inputmode="numeric"
          placeholder="0"
          class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <div class="mt-4 flex justify-end gap-2">
          <button
            @click="selectModalOpen = false"
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            취소
          </button>
          <button
            @click="confirmSelect"
            :disabled="selecting"
            class="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 dark:hover:bg-emerald-500"
          >
            선정 확정
          </button>
        </div>
      </div>
    </div>

    <!-- 직접 가격설정 모달 -->
    <div
      v-if="directPriceModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center"
      style="background: rgba(0,0,0,0.6);"
      @click.self="directPriceModalOpen = false"
    >
      <div class="w-[420px] max-w-[90vw] rounded-xl bg-white p-5 shadow-2xl dark:bg-[#1a1d23]">
        <h3 class="text-base font-semibold text-gray-900 dark:text-white m-0">직접 가격설정</h3>
        <p class="mt-1 mb-4 text-xs text-gray-500 dark:text-gray-400 m-0">
          협력사 견적요청 없이 판매가를 직접 책정합니다. 상품/카트(주문서 포함)에 반영되고 견적상태가 '견적완료'로 전환됩니다.
        </p>
        <dl class="mb-4 space-y-1.5 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800">
          <div class="flex gap-3">
            <dt class="w-24 text-gray-500 dark:text-gray-400">현재 공급가</dt>
            <dd class="tabular-nums text-gray-900 dark:text-white">
              {{ detail?.priceSummary?.sellPrice ? detail.priceSummary.sellPrice.toLocaleString('ko-KR') + '원' : '-' }}
            </dd>
          </div>
        </dl>
        <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">판매가(원) — 고객 견적서에 반영되는 최종 가격</label>
        <input
          v-model="directPriceInput"
          @blur="formatDirectPriceInput"
          type="text"
          inputmode="numeric"
          placeholder="0"
          class="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
        <div class="mt-4 flex justify-end gap-2">
          <button
            @click="directPriceModalOpen = false"
            class="cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            취소
          </button>
          <button
            @click="confirmDirectPrice"
            :disabled="directPricing"
            class="cursor-pointer rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50 dark:hover:bg-amber-500"
          >
            가격 설정
          </button>
        </div>
      </div>
    </div>

    <ToastMessage />
  </div>
</template>
