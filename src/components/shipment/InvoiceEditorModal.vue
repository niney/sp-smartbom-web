<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas-pro'
import { useCurrentUser } from '../../composables/useCurrentUser'
import { useToast } from '../../composables/useToast'
import { getInvoiceDraft, saveInvoiceDraft, renderInvoiceXlsx } from '../../services/shipmentService'
import type { Invoice, InvoiceItem } from '../../services/shipmentService'
import { uploadShipmentFile } from '../../services/uploadService'
import type { ProtoFile, ProtoRole } from '../../views/Shipment.types'

// 상업송장(Commercial Invoice) 편집·생성 모달.
// 자동 채운 데이터를 편집(HS CODE·중량·주소 등) 후, 엑셀(백엔드 생성) 또는 PDF(미리보기 DOM 캡처)로
// 만들어 파일서버에 올리고 invoiceFile 로 첨부한다(generated 이벤트로 부모에 ProtoFile 전달).
// 부모는 v-if 로 마운트 시점에만 띄운다(지연 로딩 — jspdf/html2canvas 코드 스플릿).
const props = defineProps<{ shipmentId: number | null }>()
const emit = defineEmits<{ close: []; generated: [ProtoFile] }>()

const { role } = useCurrentUser()
const { showToast } = useToast()
const myRole = computed<ProtoRole>(() => (role.value === 'ADMIN' ? 'ADMIN' : 'PARTNER'))

const loading = ref(false)
const busy = ref<'' | 'xlsx' | 'pdf'>('')
const previewEl = ref<HTMLElement | null>(null)

const inv = reactive<Invoice>(blankInvoice())

function blankInvoice(): Invoice {
  return {
    shipmentId: null,
    companyName: '',
    shipperName: '',
    shipperAddress: '',
    shipperTel: '',
    countryOfOrigin: 'China',
    consigneeCompany: '',
    consigneeContact: '',
    consigneeAddress: '',
    consigneeTel: '',
    consigneeFax: '',
    consigneeEmail: '',
    countryOfDestination: 'KOREA',
    invoiceNo: '',
    countryOfManufacture: '',
    netWeight: '',
    grossWeight: '',
    currency: 'USD',
    invoiceDate: '',
    items: [],
    totalValue: 0,
  }
}

onMounted(async () => {
  if (props.shipmentId == null) return
  loading.value = true
  try {
    const draft = await getInvoiceDraft(props.shipmentId)
    Object.assign(inv, blankInvoice(), draft)
    if (!inv.items) inv.items = []
  } catch (e) {
    showToast((e as Error).message || '인보이스 정보를 불러오지 못했습니다', 'error')
    emit('close')
  } finally {
    loading.value = false
  }
})

// ── 금액 계산 ──
const qtyNum = (q: string): number => {
  const n = parseFloat(q)
  return Number.isFinite(n) ? n : 0
}
const rowTotal = (it: InvoiceItem): number => {
  if (it.unitValue != null && qtyNum(it.qty) > 0) {
    return Math.round(it.unitValue * qtyNum(it.qty) * 100) / 100
  }
  return it.totalValue ?? 0
}
const grandTotal = computed(() => inv.items.reduce((s, it) => s + rowTotal(it), 0))
const fmtMoney = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const addItem = () => {
  inv.items.push({ description: '', hsCode: '', qty: '', currency: inv.currency || 'USD', unitValue: null, totalValue: null })
}
const removeItem = (i: number) => {
  inv.items.splice(i, 1)
}

// ── 생성 페이로드(행 합계 확정) ──
const buildPayload = (): Invoice => ({
  ...inv,
  items: inv.items.map((it) => ({ ...it, totalValue: rowTotal(it) })),
  totalValue: grandTotal.value,
})

const fileBase = () => (inv.invoiceNo || `invoice-${props.shipmentId}`).replace(/[^\w.-]+/g, '_')

const uploadToProtoFile = async (blob: Blob, filename: string): Promise<ProtoFile> => {
  const file = new File([blob], filename, { type: blob.type })
  const resp = await uploadShipmentFile(file)
  const info = resp.data?.[0]
  if (!info) throw new Error('업로드 응답이 올바르지 않습니다')
  return {
    name: info.originFileName || filename,
    size: info.size ?? file.size,
    at: new Date().toISOString(),
    by: myRole.value,
    pathToken: info.pathToken,
    uploadFileName: info.uploadFileName,
  }
}

// ── 엑셀 생성(백엔드) → 첨부 ──
const genXlsx = async () => {
  if (props.shipmentId == null || busy.value) return
  busy.value = 'xlsx'
  try {
    const blob = await renderInvoiceXlsx(props.shipmentId, buildPayload())
    const pf = await uploadToProtoFile(blob, `${fileBase()}.xlsx`)
    emit('generated', pf)
    showToast('엑셀 인보이스를 생성해 첨부했습니다')
    emit('close')
  } catch (e) {
    showToast((e as Error).message || '엑셀 생성에 실패했습니다', 'error')
  } finally {
    busy.value = ''
  }
}

// ── PDF 생성(미리보기 DOM 캡처) → 첨부 ──
const genPdf = async () => {
  if (props.shipmentId == null || busy.value || !previewEl.value) return
  busy.value = 'pdf'
  try {
    await saveInvoiceDraft(props.shipmentId, buildPayload()) // 편집본 영속화
    const canvas = await html2canvas(previewEl.value, { scale: 2, backgroundColor: '#ffffff' })
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const imgW = pageW
    const imgH = (canvas.height * imgW) / canvas.width
    const img = canvas.toDataURL('image/jpeg', 0.95)
    let heightLeft = imgH
    let position = 0
    pdf.addImage(img, 'JPEG', 0, position, imgW, imgH)
    heightLeft -= pageH
    while (heightLeft > 0) {
      position -= pageH
      pdf.addPage()
      pdf.addImage(img, 'JPEG', 0, position, imgW, imgH)
      heightLeft -= pageH
    }
    const blob = pdf.output('blob')
    const pf = await uploadToProtoFile(blob, `${fileBase()}.pdf`)
    emit('generated', pf)
    showToast('PDF 인보이스를 생성해 첨부했습니다')
    emit('close')
  } catch (e) {
    showToast((e as Error).message || 'PDF 생성에 실패했습니다', 'error')
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-6"
    style="background: rgba(0, 0, 0, 0.6)"
    @click.self="emit('close')"
  >
    <div class="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full mx-4" style="max-width: 920px">
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-700">
        <span class="text-sm font-semibold text-gray-900 dark:text-gray-100">
          상업송장 생성 · 선적 #{{ shipmentId }}
        </span>
        <div class="flex items-center gap-2">
          <button
            class="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            :disabled="!!busy || loading"
            @click="genXlsx"
          >{{ busy === 'xlsx' ? '생성 중...' : '엑셀 생성·첨부' }}</button>
          <button
            class="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            :disabled="!!busy || loading"
            @click="genPdf"
          >{{ busy === 'pdf' ? '생성 중...' : 'PDF 생성·첨부' }}</button>
          <button
            class="rounded-lg p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
            @click="emit('close')"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div v-if="loading" class="py-20 text-center text-gray-400">불러오는 중...</div>

      <div v-else class="max-h-[80vh] overflow-y-auto">
        <!-- 편집 폼 -->
        <div class="p-4 space-y-4 text-gray-900 dark:text-gray-100">
          <!-- 발송인 -->
          <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <legend class="px-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">발송인 SHIPPER</legend>
            <div class="grid grid-cols-2 gap-2">
              <label class="text-[11px] text-gray-600 dark:text-gray-300 col-span-2">회사명(헤더)
                <input v-model="inv.companyName" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">담당자
                <input v-model="inv.shipperName" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">전화
                <input v-model="inv.shipperTel" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300 col-span-2">주소 <span class="text-amber-600">(직접 입력)</span>
                <input v-model="inv.shipperAddress" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">원산지국
                <input v-model="inv.countryOfOrigin" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">목적지국
                <input v-model="inv.countryOfDestination" class="inv-in" /></label>
            </div>
          </fieldset>

          <!-- 수하인 -->
          <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <legend class="px-1 text-xs font-semibold text-amber-700 dark:text-amber-400">수하인 CONSIGNEE</legend>
            <div class="grid grid-cols-2 gap-2">
              <label class="text-[11px] text-gray-600 dark:text-gray-300">회사명
                <input v-model="inv.consigneeCompany" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">담당자
                <input v-model="inv.consigneeContact" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">전화
                <input v-model="inv.consigneeTel" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">FAX
                <input v-model="inv.consigneeFax" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">이메일
                <input v-model="inv.consigneeEmail" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">제조국
                <input v-model="inv.countryOfManufacture" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300 col-span-2">주소
                <input v-model="inv.consigneeAddress" class="inv-in" /></label>
            </div>
          </fieldset>

          <!-- 메타 -->
          <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <legend class="px-1 text-xs font-semibold text-indigo-700 dark:text-indigo-400">송장 정보</legend>
            <div class="grid grid-cols-3 gap-2">
              <label class="text-[11px] text-gray-600 dark:text-gray-300">Invoice No.
                <input v-model="inv.invoiceNo" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">통화
                <input v-model="inv.currency" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">날짜
                <input v-model="inv.invoiceDate" type="date" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">순중량(NET) <span class="text-amber-600">*</span>
                <input v-model="inv.netWeight" placeholder="예: 17.05KG" class="inv-in" /></label>
              <label class="text-[11px] text-gray-600 dark:text-gray-300">총중량(Gross) <span class="text-amber-600">*</span>
                <input v-model="inv.grossWeight" placeholder="예: 17.5KG" class="inv-in" /></label>
            </div>
          </fieldset>

          <!-- 품목 -->
          <fieldset class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <legend class="px-1 text-xs font-semibold text-violet-700 dark:text-violet-400">품목</legend>
            <table class="w-full text-[11px]">
              <thead>
                <tr class="text-gray-600 dark:text-gray-300">
                  <th class="text-left font-medium pb-1">DESCRIPTION</th>
                  <th class="font-medium pb-1 w-24">HS CODE <span class="text-amber-600">*</span></th>
                  <th class="font-medium pb-1 w-20">수량</th>
                  <th class="font-medium pb-1 w-24">단가</th>
                  <th class="font-medium pb-1 w-24 text-right">금액</th>
                  <th class="w-6"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(it, i) in inv.items" :key="i">
                  <td class="pr-1 py-0.5"><input v-model="it.description" class="inv-in" /></td>
                  <td class="px-1 py-0.5"><input v-model="it.hsCode" class="inv-in text-center" /></td>
                  <td class="px-1 py-0.5"><input v-model="it.qty" class="inv-in text-center" /></td>
                  <td class="px-1 py-0.5"><input v-model.number="it.unitValue" type="number" step="0.01" class="inv-in text-right" /></td>
                  <td class="px-1 py-0.5 text-right tabular-nums">{{ fmtMoney(rowTotal(it)) }}</td>
                  <td class="text-center">
                    <button class="text-gray-400 hover:text-red-600 cursor-pointer" @click="removeItem(i)">✕</button>
                  </td>
                </tr>
                <tr v-if="inv.items.length === 0">
                  <td colspan="6" class="py-2 text-center text-gray-400">품목이 없습니다.</td>
                </tr>
              </tbody>
            </table>
            <div class="flex items-center justify-between mt-2">
              <button class="text-[11px] text-indigo-600 hover:underline cursor-pointer" @click="addItem">+ 품목 추가</button>
              <span class="text-xs font-semibold">합계: {{ inv.currency }} {{ fmtMoney(grandTotal) }}</span>
            </div>
          </fieldset>

          <p class="text-[11px] text-amber-600 dark:text-amber-500">* HS CODE·순중량·총중량은 직접 입력하세요. PDF는 아래 미리보기를 그대로 캡처합니다.</p>
        </div>

        <!-- 미리보기 (PDF 캡처 대상 — 흰 문서, 인라인 스타일) -->
        <div class="px-4 pb-5">
          <div class="text-[11px] text-gray-400 mb-1">미리보기</div>
          <div class="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded">
            <div
              ref="previewEl"
              style="width: 760px; margin: 0 auto; background: #fff; color: #111; padding: 24px; font-family: Arial, 'Malgun Gothic', sans-serif; font-size: 12px"
            >
              <div style="text-align: center; font-weight: 700; font-size: 14px; color: #333; padding-bottom: 6px; border-bottom: 1px solid #ccc">
                {{ inv.companyName || ' ' }}
              </div>
              <div style="text-align: center; font-weight: 800; font-size: 20px; letter-spacing: 1px; padding: 10px 0">
                COMMERCIAL INVOICE <span style="font-size: 14px">商业发票</span>
              </div>

              <table style="width: 100%; border-collapse: collapse; margin-top: 6px">
                <tr>
                  <td style="width: 62%; vertical-align: top; border: 1px solid #ccc; padding: 6px">
                    <div style="font-weight: 700; font-size: 11px; color: #555; margin-bottom: 3px">SHIPPER 寄货人</div>
                    <div><b>{{ inv.companyName }}</b></div>
                    <div>{{ inv.shipperName }}</div>
                    <div style="color: #333">{{ inv.shipperAddress }}</div>
                    <div>TEL: {{ inv.shipperTel }}</div>
                  </td>
                  <td style="vertical-align: top; border: 1px solid #ccc; padding: 6px">
                    <div>COUNTRY OF ORIGINAL 发件地国家</div>
                    <div style="font-weight: 700; margin-bottom: 6px">{{ inv.countryOfOrigin }}</div>
                    <div>COUNTRY OF DESTINATION 目的地国家</div>
                    <div style="font-weight: 700">{{ inv.countryOfDestination }}</div>
                  </td>
                </tr>
                <tr>
                  <td style="vertical-align: top; border: 1px solid #ccc; padding: 6px">
                    <div style="font-weight: 700; font-size: 11px; color: #555; margin-bottom: 3px">CONSIGNEE 收货人</div>
                    <div><b>{{ inv.consigneeCompany }}</b></div>
                    <div>{{ inv.consigneeContact }}</div>
                    <div style="color: #333">{{ inv.consigneeAddress }}</div>
                    <div>TEL: {{ inv.consigneeTel }} &nbsp; FAX: {{ inv.consigneeFax }}</div>
                    <div>EMAIL: {{ inv.consigneeEmail }}</div>
                  </td>
                  <td style="vertical-align: top; border: 1px solid #ccc; padding: 6px">
                    <div>Invoice No.: <b>{{ inv.invoiceNo }}</b></div>
                    <div>Manufacture 原产国: {{ inv.countryOfManufacture }}</div>
                    <div>Date 日期: {{ inv.invoiceDate }}</div>
                    <div>NET 净重: {{ inv.netWeight }}</div>
                    <div>Gross 毛重: {{ inv.grossWeight }}</div>
                  </td>
                </tr>
              </table>

              <table style="width: 100%; border-collapse: collapse; margin-top: 8px">
                <thead>
                  <tr style="background: #eee">
                    <th style="border: 1px solid #ccc; padding: 4px; text-align: left">DESCRIPTION 品名</th>
                    <th style="border: 1px solid #ccc; padding: 4px">HS CODE</th>
                    <th style="border: 1px solid #ccc; padding: 4px">NO.OF UNIT</th>
                    <th style="border: 1px solid #ccc; padding: 4px">CUR</th>
                    <th style="border: 1px solid #ccc; padding: 4px">UNIT VALUE</th>
                    <th style="border: 1px solid #ccc; padding: 4px">TOTAL VALUE</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(it, i) in inv.items" :key="i">
                    <td style="border: 1px solid #ccc; padding: 4px">{{ it.description }}</td>
                    <td style="border: 1px solid #ccc; padding: 4px; text-align: center">{{ it.hsCode }}</td>
                    <td style="border: 1px solid #ccc; padding: 4px; text-align: center">{{ it.qty }}</td>
                    <td style="border: 1px solid #ccc; padding: 4px; text-align: center">{{ it.currency }}</td>
                    <td style="border: 1px solid #ccc; padding: 4px; text-align: right">{{ it.unitValue != null ? fmtMoney(it.unitValue) : '' }}</td>
                    <td style="border: 1px solid #ccc; padding: 4px; text-align: right">{{ fmtMoney(rowTotal(it)) }}</td>
                  </tr>
                  <tr>
                    <td colspan="5" style="border: 1px solid #ccc; padding: 4px; text-align: right; font-weight: 700">
                      Total Value 总申报价值 ({{ inv.currency }})
                    </td>
                    <td style="border: 1px solid #ccc; padding: 4px; text-align: right; font-weight: 700">{{ fmtMoney(grandTotal) }}</td>
                  </tr>
                </tbody>
              </table>

              <div style="margin-top: 16px; display: flex; justify-content: space-between; color: #333">
                <div>Signature / Title 寄货人签署 / 职位 : ____________</div>
                <div>Date 日期 : {{ inv.invoiceDate }}</div>
              </div>
              <div style="margin-top: 10px; color: #333">Company Stamp 公司印章 :</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
