<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { authFetch } from '../services/fetchService'
import { useToast } from '../composables/useToast'
import ToastMessage from '../components/ui/ToastMessage.vue'

const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const { showToast } = useToast()

const currentRate = ref<number | null>(null)
const rateInput = ref('')
const loading = ref(false)
const saving = ref(false)

// 위안화 부화폐(CNY→USD) — 위안화 1 = ? 달러
const cnyRate = ref<number | null>(null)
const cnyRateInput = ref('')
const cnySaving = ref(false)

const fetchRate = async () => {
  loading.value = true
  try {
    const [usdRes, cnyRes] = await Promise.all([
      authFetch(`${searchServerUrl}/api/exchangeRate/usd`),
      authFetch(`${searchServerUrl}/api/exchangeRate/cny`),
    ])
    const usdJson: { result: boolean; data?: number } = await usdRes.json()
    if (usdJson.result && usdJson.data != null) {
      currentRate.value = usdJson.data
      rateInput.value = Number(usdJson.data).toLocaleString('en-US', { maximumFractionDigits: 2 })
    }
    const cnyJson: { result: boolean; data?: number } = await cnyRes.json()
    if (cnyJson.result && cnyJson.data != null) {
      cnyRate.value = cnyJson.data
      cnyRateInput.value = Number(cnyJson.data).toLocaleString('en-US', { maximumFractionDigits: 6 })
    }
  } catch (e) {
    showToast(e instanceof Error ? e.message : '환율 조회에 실패했습니다.', 'error')
  } finally {
    loading.value = false
  }
}
onMounted(fetchRate)

const formatRate = () => {
  const num = parseFloat(rateInput.value.replace(/[^0-9.]/g, ''))
  rateInput.value = num > 0 ? num.toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''
}

const formatCnyRate = () => {
  const num = parseFloat(cnyRateInput.value.replace(/[^0-9.]/g, ''))
  cnyRateInput.value = num > 0 ? num.toLocaleString('en-US', { maximumFractionDigits: 6 }) : ''
}

const saveRate = async () => {
  const rate = parseFloat(rateInput.value.replace(/[^0-9.]/g, ''))
  if (!rate || rate <= 0) {
    showToast('환율을 입력해주세요.', 'error')
    return
  }
  if (saving.value) return
  saving.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/usd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rate }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '환율 저장에 실패했습니다.', 'error')
      return
    }
    showToast('환율이 저장되었습니다.', 'success')
    fetchRate()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '환율 저장에 실패했습니다.', 'error')
  } finally {
    saving.value = false
  }
}

const saveCnyRate = async () => {
  const rate = parseFloat(cnyRateInput.value.replace(/[^0-9.]/g, ''))
  if (!rate || rate <= 0) {
    showToast('환율을 입력해주세요.', 'error')
    return
  }
  if (cnySaving.value) return
  cnySaving.value = true
  try {
    const res = await authFetch(`${searchServerUrl}/api/exchangeRate/cny`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rate }),
    })
    const json: { result: boolean; message?: string } = await res.json()
    if (!json.result) {
      showToast(json.message || '환율 저장에 실패했습니다.', 'error')
      return
    }
    showToast('위안화 환율이 저장되었습니다.', 'success')
    fetchRate()
  } catch (e) {
    showToast(e instanceof Error ? e.message : '환율 저장에 실패했습니다.', 'error')
  } finally {
    cnySaving.value = false
  }
}
</script>

<template>
  <div class="p-6">
    <div style="max-width: 640px">
      <h1 class="mb-2 text-base font-bold text-gray-900 dark:text-white">환율 설정</h1>
      <p class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        USD → KRW 기준 환율입니다. PCB 협력사 선정·발주 시 이 값이 기본 환율로 제시되며, 건별로 조정해 확정(박제)할 수 있습니다.
      </p>

      <div class="rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
        <div v-if="loading" class="py-6 text-center text-gray-400">로딩 중...</div>
        <template v-else>
          <div class="mb-4">
            <div class="text-xs text-gray-500 dark:text-gray-400">현재 환율</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-gray-900 dark:text-white">
              {{ currentRate != null ? currentRate.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' 원/$' : '-' }}
            </div>
          </div>
          <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">USD → KRW 환율 (원/$)</label>
          <div class="flex items-center gap-2">
            <input
              v-model="rateInput"
              @blur="formatRate"
              type="text"
              inputmode="decimal"
              placeholder="예: 1350"
              class="w-40 rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
            <span class="text-sm text-gray-400">원/$</span>
            <button
              @click="saveRate"
              :disabled="saving"
              class="ml-2 cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {{ saving ? '저장 중...' : '저장' }}
            </button>
          </div>
        </template>
      </div>

      <!-- 위안화 부화폐 환율 -->
      <p class="mb-2 mt-6 text-sm text-gray-500 dark:text-gray-400">
        위안화(CNY) → USD 환율입니다. 부화폐로 위안화를 쓰는 협력사가 위안화로 입력할 때 달러(정본)로 환산하는 기준값입니다. (한국수출입은행 CNH 시세를 USD와 교차계산하며, API 장애 시 이 값으로 fallback)
      </p>
      <div class="rounded-lg border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
        <div v-if="loading" class="py-6 text-center text-gray-400">로딩 중...</div>
        <template v-else>
          <div class="mb-4">
            <div class="text-xs text-gray-500 dark:text-gray-400">현재 환율</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-gray-900 dark:text-white">
              {{ cnyRate != null ? '¥1 = $' + cnyRate.toLocaleString('en-US', { maximumFractionDigits: 6 }) : '-' }}
            </div>
          </div>
          <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">CNY → USD 환율 (¥1 = $?)</label>
          <div class="flex items-center gap-2">
            <span class="text-sm text-gray-400">¥1 = $</span>
            <input
              v-model="cnyRateInput"
              @blur="formatCnyRate"
              type="text"
              inputmode="decimal"
              placeholder="예: 0.139"
              class="w-40 rounded-lg border border-gray-200 bg-white px-3 py-2 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
            <button
              @click="saveCnyRate"
              :disabled="cnySaving"
              class="ml-2 cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {{ cnySaving ? '저장 중...' : '저장' }}
            </button>
          </div>
        </template>
      </div>
    </div>
    <ToastMessage />
  </div>
</template>
