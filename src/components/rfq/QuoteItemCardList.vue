<script setup lang="ts">
import moment from 'moment'

export type PartnerSource = 'partner' | 'digikey' | 'unikeyic' | 'samplepcb'

export interface PartnerRow {
  source: PartnerSource
  partnerName: string
  partnerEstimateItemId: number
  estimateItemId: number
  unitPrice: number | null
  totalPrice: number | null
  stock: number | null
  qty: number | null
  expectedDelivery: string | null
  dateCode: string | null
  deliveryDate: string | null
  pkg: string | null
  isLowestPrice: boolean
  isShortestDelivery: boolean
  // 회신 수량 < 세트 반영 필요수량
  isUnderNeeded: boolean
  selectedPrice: import('../../types/bom').SelectedPrice | null
}

export interface ItemCard {
  pcbPartDocId: string
  partName: string | null
  description: string | null
  manufacturerName: string | null
  qty: number
  // 세트 반영 필요수량 (세트 정보 없으면 null → 기존 qty 표시)
  neededQty: number | null
  neededQtyTooltip: string | null
  baseUnitPrice: number | null
  estimateItemId: number | null
  partners: PartnerRow[]
  recommendation: string
}

const props = defineProps<{
  itemCards: ItemCard[]
  selectedPartners: Map<number, number>
  recommendedPartners?: Map<number, number>
}>()

const emit = defineEmits<{
  'select-partner': [card: ItemCard, partner: PartnerRow]
}>()

const isSelected = (partner: PartnerRow) => {
  return props.selectedPartners.get(partner.estimateItemId) === partner.partnerEstimateItemId
}

const isRecommended = (partner: PartnerRow) => {
  return props.recommendedPartners?.get(partner.estimateItemId) === partner.partnerEstimateItemId
}

const isDisabled = (card: ItemCard) => !card.pcbPartDocId

// 현재 선정(추천 포함)된 공급처가 필요수량 미달인지
const selectedUnderNeeded = (card: ItemCard): boolean =>
  card.partners.some((p) => isSelected(p) && p.isUnderNeeded)

const cardStatus = (card: ItemCard) => {
  if (!card.pcbPartDocId) return 'disabled'
  if (card.partners.length === 0) return 'no-partner'
  if (card.estimateItemId && props.selectedPartners.has(card.estimateItemId)) return 'selected'
  return 'pending'
}

const formatPrice = (price: number | null | undefined) => {
  if (price == null) return '-'
  return price.toLocaleString() + '원'
}

const formatDate = (dateStr: string | null) => {
  if (!dateStr) return '-'
  return moment(dateStr).format('YYYY-MM-DD')
}

const formatDelivery = (value: string | null) => {
  if (!value) return '-'
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value
  const days = moment(value).diff(moment(), 'days')
  if (days <= 0) return '즉시'
  if (days <= 30) return `${Math.ceil(days / 7)}주`
  return `${Math.ceil(days / 30)}개월`
}
</script>

<template>
  <div class="space-y-4">
    <div
      v-for="card in itemCards"
      :key="card.pcbPartDocId"
      class="rounded-lg border bg-white dark:bg-gray-800"
      :class="[
        cardStatus(card) === 'selected' ? 'border-indigo-200 dark:border-indigo-800' : 'border-gray-200 dark:border-gray-700',
        isDisabled(card) ? 'opacity-50' : ''
      ]"
    >
      <!-- 카드 헤더 -->
      <div class="flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-gray-700">
        <div class="flex items-center gap-3">
          <span class="text-base font-bold text-gray-900 dark:text-white">{{ card.partName || card.pcbPartDocId }}</span>
          <template v-if="card.neededQty != null">
            <span
              class="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400"
              :title="card.neededQtyTooltip ?? undefined"
            >
              필요수량: {{ card.neededQty.toLocaleString() }} EA
            </span>
            <span v-if="card.neededQty !== card.qty" class="text-xs text-gray-400 dark:text-gray-500">
              주문수량 {{ card.qty.toLocaleString() }}
            </span>
          </template>
          <span v-else class="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            필요수량: {{ card.qty }} EA
          </span>
        </div>
        <div class="flex items-center gap-2">
          <span
            v-if="selectedUnderNeeded(card)"
            class="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
          >
            선정 수량 미달
          </span>
          <span
            v-if="cardStatus(card) === 'disabled'"
            class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-400 dark:bg-gray-700 dark:text-gray-500"
          >
            선택 불가
          </span>
          <span
            v-else-if="cardStatus(card) === 'selected'"
            class="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400"
          >
            비교 완료
          </span>
          <span
            v-else-if="cardStatus(card) === 'no-partner'"
            class="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-gray-700 dark:text-gray-400"
          >
            견적 없음
          </span>
          <span
            v-else
            class="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
          >
            선정 대기
          </span>
        </div>
      </div>

      <!-- 카드 본문: 협력사 테이블 -->
      <div v-if="card.partners.length > 0" class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="text-gray-500 text-xs border-b border-gray-100 dark:text-gray-400 dark:border-gray-700">
              <th class="px-5 py-2 text-left font-medium w-16">선정</th>
              <th class="px-4 py-2 text-left font-medium">공급처명</th>
              <th class="px-4 py-2 text-right font-medium">공급가능</th>
              <th class="px-4 py-2 text-right font-medium">수량</th>
              <th class="px-4 py-2 text-right font-medium">단가</th>
              <th class="px-4 py-2 text-right font-medium">총액</th>
              <th class="px-4 py-2 text-left font-medium">납기</th>
              <th class="px-4 py-2 text-left font-medium">D/C</th>
              <th class="px-4 py-2 text-left font-medium">납기일</th>
              <th class="px-4 py-2 text-left font-medium">배지</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="partner in card.partners"
              :key="partner.partnerEstimateItemId"
              class="border-b border-gray-50 last:border-b-0 transition-colors dark:border-gray-700/50"
              :class="[
                isSelected(partner)
                  ? (isRecommended(partner)
                      ? 'bg-amber-50/50 dark:bg-amber-900/10'
                      : 'bg-indigo-50/50 dark:bg-indigo-900/10')
                  : '',
                partner.unitPrice == null ? 'opacity-40' : 'hover:bg-gray-50 dark:hover:bg-gray-700/30',
              ]"
            >
              <td class="px-5 py-2.5">
                <button
                  @click="emit('select-partner', card, partner)"
                  :disabled="isDisabled(card) || partner.unitPrice == null"
                  class="flex items-center gap-1.5 disabled:cursor-not-allowed"
                  :title="isSelected(partner) ? (isRecommended(partner) ? '시스템 추천 (미저장)' : '사용자 선정') : ''"
                >
                  <span
                    class="inline-flex items-center justify-center w-5 h-5 rounded-full border-2 transition-colors"
                    :class="isSelected(partner)
                      ? (isRecommended(partner)
                          ? 'border-amber-500 bg-white border-dashed dark:border-amber-400 dark:bg-transparent'
                          : 'border-indigo-600 bg-indigo-600 dark:border-indigo-400 dark:bg-indigo-400')
                      : 'border-gray-300 hover:border-indigo-400 dark:border-gray-500 dark:hover:border-indigo-400'"
                  >
                    <span
                      v-if="isSelected(partner)"
                      class="w-2 h-2 rounded-full"
                      :class="isRecommended(partner) ? 'bg-amber-500 dark:bg-amber-400' : 'bg-white'"
                    ></span>
                  </span>
                  <span
                    v-if="isSelected(partner) && isRecommended(partner)"
                    class="inline-flex items-center rounded px-1 py-px text-[9px] font-medium leading-none bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                  >추천</span>
                </button>
              </td>
              <td class="px-4 py-2.5 font-medium text-gray-900 dark:text-white">
                <div class="flex items-center gap-1.5">
                  <span>{{ partner.partnerName }}</span>
                  <span
                    v-if="partner.source !== 'partner'"
                    class="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium"
                    :class="partner.source === 'digikey'
                      ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300'
                      : partner.source === 'unikeyic'
                        ? 'bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300'
                        : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300'"
                  >외부</span>
                </div>
              </td>
              <td class="px-4 py-2.5 text-right text-gray-700 dark:text-gray-300">
                {{ partner.stock != null ? partner.stock.toLocaleString() : '-' }}
              </td>
              <td
                class="px-4 py-2.5 text-right"
                :class="partner.isUnderNeeded ? 'text-rose-500 dark:text-rose-400 font-medium' : 'text-gray-700 dark:text-gray-300'"
                :title="partner.isUnderNeeded ? '세트 반영 필요수량 미달' : undefined"
              >
                {{ partner.qty != null ? partner.qty.toLocaleString() : '-' }}
              </td>
              <td class="px-4 py-2.5 text-right font-medium text-gray-900 dark:text-white">
                {{ formatPrice(partner.unitPrice) }}
              </td>
              <td class="px-4 py-2.5 text-right font-bold text-gray-900 dark:text-white">
                {{ formatPrice(partner.totalPrice) }}
              </td>
              <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300">
                {{ formatDelivery(partner.expectedDelivery) }}
              </td>
              <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300">
                {{ partner.dateCode || '-' }}
              </td>
              <td class="px-4 py-2.5 text-gray-700 dark:text-gray-300">
                {{ partner.deliveryDate ? formatDate(partner.deliveryDate) : '-' }}
              </td>
              <td class="px-4 py-2.5">
                <div class="flex gap-1.5">
                  <span
                    v-if="partner.isShortestDelivery"
                    class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                  >
                    최단납기
                  </span>
                  <span
                    v-if="partner.isLowestPrice"
                    class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                  >
                    최저가
                  </span>
                  <span
                    v-if="partner.isUnderNeeded"
                    class="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                  >
                    수량 미달
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 견적 없음 -->
      <div v-else class="px-5 py-4 text-sm text-gray-400">
        요청된 협력사 견적이 없습니다.
      </div>

      <!-- 시스템 추천 사유 -->
      <div
        v-if="card.recommendation"
        class="px-5 py-3 border-t border-gray-100 bg-gray-50/50 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-400"
      >
        <span class="inline-flex items-center gap-1">
          <svg class="w-3.5 h-3.5 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
            <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z" clip-rule="evenodd" />
          </svg>
          시스템 추천 사유: {{ card.recommendation }}
        </span>
      </div>
    </div>
  </div>
</template>
