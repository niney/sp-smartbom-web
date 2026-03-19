<script setup lang="ts">
import { ref, watch } from 'vue'
import type { SpEstimateItemDTO, CCResult, SpPartnerEstimateItemCreateDTO, Partner, SelectedPrice } from '../../types/bom'
import { authFetch } from '../../services/fetchService'
import { useToast } from '../../composables/useToast'

const props = defineProps<{
  isOpen: boolean
  item: SpEstimateItemDTO | null
  samplepcbUrl: string
  searchServerUrl: string
}>()

const emit = defineEmits<{
  close: []
}>()

const { showToast } = useToast()

interface ExistingRfq {
  id: number
  mbNo: number
  status: string | null
  selectedPrice: SelectedPrice | null
  partnerName: string | null
}

const partners = ref<Partner[]>([])
const loading = ref(false)
const requestedPartners = ref<Set<string>>(new Set())
const requestingPartners = ref<Set<string>>(new Set())
const existingRfqMap = ref<Map<string, ExistingRfq>>(new Map())

const fetchPartners = async () => {
  if (!props.samplepcbUrl) return
  try {
    const response = await fetch(`${props.samplepcbUrl}/api/partner?w=rpl`, {
      method: 'GET',
      credentials: 'include',
    })
    const json = await response.json()
    if (json.result && Array.isArray(json.data)) {
      partners.value = json.data
    }
  } catch (e) {
    console.error('협력사 목록 로딩 실패:', e)
  }
}

const fetchExistingRfqs = async () => {
  if (!props.item?.id || !props.searchServerUrl) return
  try {
    const response = await authFetch(
      `${props.searchServerUrl}/api/spEstimates/${props.item.id}/partnerEstimateItems?page=0&size=100`,
    )
    const json = await response.json()
    if (json.result && Array.isArray(json.data)) {
      const map = new Map<string, ExistingRfq>()
      const already = new Set<string>()
      for (const item of json.data) {
        const mbNo = String(item.mbNo)
        map.set(mbNo, item)
        already.add(mbNo)
      }
      existingRfqMap.value = map
      requestedPartners.value = already
    }
  } catch (e) {
    console.error('기존 견적요청 조회 실패:', e)
  }
}

watch(() => props.isOpen, async (open) => {
  if (open) {
    requestedPartners.value = new Set()
    requestingPartners.value = new Set()
    existingRfqMap.value = new Map()
    loading.value = true
    await Promise.all([fetchPartners(), fetchExistingRfqs()])
    loading.value = false
  }
})

const handlePartnerRfq = async (partner: Partner) => {
  if (!props.item?.id) return
  const mbNo = partner.mb_no
  const s1 = new Set(requestingPartners.value)
  s1.add(mbNo)
  requestingPartners.value = s1
  try {
    const body: SpPartnerEstimateItemCreateDTO[] = [{
      estimateItemId: props.item.id,
      mbNo: Number(mbNo),
    }]
    const response = await authFetch(`${props.searchServerUrl}/api/spPartnerOrders/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result: CCResult<any> = await response.json()
    if (result.result) {
      const s2 = new Set(requestedPartners.value)
      s2.add(mbNo)
      requestedPartners.value = s2
      showToast(`${partner.mb_2}에 견적요청을 전송했습니다.`, 'success')
    } else {
      showToast('견적요청 전송에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('[PartRfq] 견적요청 실패:', e)
    showToast('견적요청 전송에 실패하였습니다.', 'error')
  } finally {
    const s3 = new Set(requestingPartners.value)
    s3.delete(mbNo)
    requestingPartners.value = s3
  }
}

const handlePartnerRfqCancel = async (partner: Partner) => {
  if (!props.item?.id) return
  const mbNo = partner.mb_no
  const s1 = new Set(requestingPartners.value)
  s1.add(mbNo)
  requestingPartners.value = s1
  try {
    const body: SpPartnerEstimateItemCreateDTO[] = [{
      estimateItemId: props.item.id,
      mbNo: Number(mbNo),
      partnerEstimateItemId: null,
    }]
    const response = await authFetch(`${props.searchServerUrl}/api/spPartnerOrders/_batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result: CCResult<any> = await response.json()
    if (result.result) {
      const s2 = new Set(requestedPartners.value)
      s2.delete(mbNo)
      requestedPartners.value = s2
      const map = new Map(existingRfqMap.value)
      map.delete(mbNo)
      existingRfqMap.value = map
      showToast(`${partner.mb_2} 견적요청을 해제했습니다.`, 'success')
    } else {
      showToast('견적요청 해제에 실패하였습니다.', 'error')
    }
  } catch (e) {
    console.error('[PartRfq] 견적요청 해제 실패:', e)
    showToast('견적요청 해제에 실패하였습니다.', 'error')
  } finally {
    const s3 = new Set(requestingPartners.value)
    s3.delete(mbNo)
    requestingPartners.value = s3
  }
}
</script>

<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 flex items-center justify-center"
    style="background: rgba(0,0,0,0.6);"
    @click.self="emit('close')"
  >
    <div
      class="flex flex-col rounded-xl shadow-2xl bg-white text-gray-900 dark:bg-[#1a1d23] dark:text-white"
      style="width: 560px; max-width: 90vw; max-height: 80vh;"
    >
      <!-- 헤더 -->
      <div class="flex items-center justify-between px-5 py-4 border-b shrink-0 border-gray-200 dark:border-gray-700">
        <div>
          <h3 class="text-base font-semibold m-0">부품 견적요청</h3>
          <div v-if="item?.analysisMeta.parts" class="flex items-center gap-3 mt-1 text-xs text-gray-500 dark:text-gray-400">
            <span>MPN: <span class="text-gray-900 dark:text-white font-medium">{{ item.analysisMeta.parts.partName }}</span></span>
            <span>MANUFACTURER: <span class="text-gray-900 dark:text-white font-medium">{{ item.analysisMeta.parts.manufacturerName }}</span></span>
          </div>
        </div>
        <button
          class="w-7 h-7 flex items-center justify-center rounded transition-colors cursor-pointer
            text-gray-400 hover:text-gray-700 hover:bg-gray-100
            dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10"
          @click="emit('close')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 본문 -->
      <div class="flex-1 overflow-auto px-5 py-4">
        <!-- 로딩 -->
        <div v-if="loading" class="flex items-center justify-center py-12">
          <svg class="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span class="ml-2 text-sm text-gray-500 dark:text-gray-400">협력사 목록 로딩중...</span>
        </div>

        <!-- 협력사 리스트 -->
        <div v-else-if="partners.length > 0" class="flex flex-col gap-0">
          <!-- 헤더 -->
          <div class="flex items-center px-3 py-2 text-[11px] font-medium text-gray-400 dark:text-gray-500 uppercase border-b border-gray-100 dark:border-gray-700">
            <span class="flex-1">협력사</span>
            <span class="w-36 text-center">이메일</span>
            <span class="w-16 text-center">분류</span>
            <span class="w-20 text-center">액션</span>
          </div>
          <!-- 항목 -->
          <div
            v-for="partner in partners"
            :key="partner.mb_no"
            class="flex items-center px-3 py-2.5 border-b border-gray-50 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
          >
            <div class="flex-1 min-w-0">
              <span class="text-sm font-medium text-gray-900 dark:text-white truncate">{{ partner.mb_2 }}</span>
              <span v-if="partner.mb_name" class="ml-1.5 text-xs text-gray-400 dark:text-gray-500">{{ partner.mb_name }}</span>
            </div>
            <span class="w-36 text-center text-xs text-gray-500 dark:text-gray-400 truncate">{{ partner.mb_email }}</span>
            <span class="w-16 text-center">
              <span v-if="partner.mb_14" class="inline-block px-1.5 py-0.5 text-[10px] rounded bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">{{ partner.mb_14 }}</span>
            </span>
            <span class="w-20 text-center">
              <!-- 견적접수: 해제 불가 -->
              <button
                v-if="requestedPartners.has(partner.mb_no) && existingRfqMap.get(partner.mb_no)?.selectedPrice"
                disabled
                class="text-xs px-2.5 py-1 rounded border cursor-not-allowed
                  border-teal-200 bg-teal-50 text-teal-500 dark:border-teal-600 dark:bg-teal-500/10 dark:text-teal-400"
              >
                견적접수
              </button>
              <!-- 요청됨: 클릭하면 해제 -->
              <button
                v-else-if="requestedPartners.has(partner.mb_no)"
                :disabled="requestingPartners.has(partner.mb_no)"
                class="text-xs px-2.5 py-1 rounded border transition-colors cursor-pointer
                  border-gray-300 bg-gray-50 text-gray-500 hover:border-red-400 hover:bg-red-50 hover:text-red-500
                  dark:border-gray-600 dark:bg-gray-700 dark:text-gray-400 dark:hover:border-red-400 dark:hover:bg-red-500/10 dark:hover:text-red-400
                  disabled:opacity-50 disabled:cursor-not-allowed"
                @click="handlePartnerRfqCancel(partner)"
              >
                <template v-if="requestingPartners.has(partner.mb_no)">
                  <svg class="w-3 h-3 animate-spin inline" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                </template>
                <template v-else>요청됨</template>
              </button>
              <button
                v-else
                :disabled="requestingPartners.has(partner.mb_no)"
                class="text-xs px-2.5 py-1 rounded border transition-colors cursor-pointer
                  border-teal-300 text-teal-600 hover:bg-teal-50 hover:border-teal-400
                  dark:border-teal-500/50 dark:text-teal-400 dark:hover:bg-teal-500/10 dark:hover:border-teal-400
                  disabled:opacity-50 disabled:cursor-not-allowed"
                @click="handlePartnerRfq(partner)"
              >
                <template v-if="requestingPartners.has(partner.mb_no)">
                  <svg class="w-3 h-3 animate-spin inline" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                </template>
                <template v-else>요청</template>
              </button>
            </span>
          </div>
        </div>

        <!-- 빈 상태 -->
        <div v-else class="py-12 text-center text-sm text-gray-400 dark:text-gray-500">
          등록된 협력사가 없습니다.
        </div>
      </div>

      <!-- 푸터 -->
      <div class="flex justify-end px-5 py-3 border-t shrink-0 border-gray-200 dark:border-gray-700">
        <button
          class="text-xs px-4 py-1.5 rounded-lg border transition-colors cursor-pointer
            border-gray-300 text-gray-600 hover:bg-gray-100
            dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/10"
          @click="emit('close')"
        >
          닫기
        </button>
      </div>
    </div>
  </div>
</template>
