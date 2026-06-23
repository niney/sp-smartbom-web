<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useCurrentUser } from '../composables/useCurrentUser'
import { useAppMode } from '../composables/useAppMode'
import { authFetch } from '../services/fetchService'
import type { UserRole } from '../types/auth'

const route = useRoute()
const { role } = useCurrentUser()
const { mode } = useAppMode()

interface MenuChild {
  name: string
  path: string
  icon: string
  roles: UserRole[]
  children?: MenuChild[] // 3단계 하위 (예: 물류/선적 > 입고/출고)
}

interface MenuItem {
  name: string
  path: string
  icon: string
  roles: UserRole[]
  children?: MenuChild[]
}

const bomMenuItems: MenuItem[] = [
  {
    name: '견적관리',
    path: '/bom-review',
    icon: 'file-invoice-dollar',
    roles: ['ADMIN'],
    children: [
      { name: 'BOM 검토', path: '/bom-review', icon: 'list-check', roles: ['ADMIN'] },
      { name: 'RFQ 내역', path: '/rfq-history', icon: 'file-lines', roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
    ],
  },
  {
    name: '주문관리',
    path: '/shop-order',
    icon: 'truck',
    roles: ['ADMIN'],
    children: [
      { name: 'BOM 발주', path: '/shop-order', icon: 'file-invoice', roles: ['ADMIN'] },
      { name: '발주 내역', path: '/purchase-order-history', icon: 'clipboard-list', roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
      { name: '물류/선적', path: '/shipment-tracking', icon: 'ship', roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
    ],
  },
]

const pcbMenuItems: MenuItem[] = [
  {
    name: '견적관리',
    path: '/pcb-review',
    icon: 'file-invoice-dollar',
    roles: ['ADMIN'],
    children: [
      { name: 'PCB 검토', path: '/pcb-review', icon: 'list-check', roles: ['ADMIN'] },
      { name: 'PCB 견적 현황', path: '/pcb-rfq-history', icon: 'file-lines', roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
    ],
  },
  {
    name: '주문관리',
    path: '/pcb-shop-order',
    icon: 'truck',
    roles: ['ADMIN'],
    children: [
      { name: 'PCB 주문 현황', path: '/pcb-shop-order', icon: 'file-invoice', roles: ['ADMIN'] },
      { name: 'PCB 발주 내역', path: '/pcb-purchase-order-history', icon: 'clipboard-list', roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
      // 물류/선적 — 협력사/관리자는 단일 링크, MD는 입고/출고(레거시) + 직송 건 중계(읽기전용)
      {
        name: '물류/선적',
        path: '/pcb-shipment-tracking',
        icon: 'ship',
        roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'],
        children: [
          { name: 'PCB 입고', path: '/pcb-shipment-inbound', icon: 'truck-ramp-box', roles: ['MASTER_DEALER'] },
          { name: 'PCB 출고', path: '/pcb-shipment-outbound', icon: 'truck-fast', roles: ['MASTER_DEALER'] },
          { name: 'PCB 중계 물류', path: '/pcb-shipment-relay', icon: 'eye', roles: ['MASTER_DEALER'] },
        ],
      },
    ],
  },
  // PCB A/S · 완료 내역 — 상위(큰) 메뉴 (하위 없음)
  {
    name: 'PCB A/S',
    path: '/pcb-as',
    icon: 'screwdriver-wrench',
    roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'],
  },
  {
    name: '완료 내역',
    path: '/pcb-completed',
    icon: 'box-archive',
    roles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'],
  },
]

// 설정 — BOM/PCB 모드와 무관한 전역 설정 컨텍스트 (TopBar 톱니바퀴로 진입)
const settingsMenuItems: MenuItem[] = [
  {
    name: '설정',
    path: '/settings/exchange-rate',
    icon: 'gear',
    roles: ['ADMIN'],
    children: [
      { name: '환율 설정', path: '/settings/exchange-rate', icon: 'money-bill-transfer', roles: ['ADMIN'] },
      { name: '거래 통화', path: '/settings/partner-currency', icon: 'coins', roles: ['ADMIN'] },
      { name: '마스터딜러 소속', path: '/settings/master-dealer-partners', icon: 'sitemap', roles: ['ADMIN'] },
    ],
  },
]

// 설정 화면(/settings/*)에 있으면 모드 메뉴 대신 설정 메뉴를 노출
const isSettingsContext = computed(() => route.path.startsWith('/settings'))

const menuItems = computed(() => {
  const source = isSettingsContext.value
    ? settingsMenuItems
    : mode.value === 'PCB' ? pcbMenuItems : bomMenuItems
  return source
    .map(item => {
      const visibleChildren = item.children
        ?.filter(c => c.roles.includes(role.value))
        .map(c => ({ ...c, children: c.children?.filter(g => g.roles.includes(role.value)) }))
      return { ...item, children: visibleChildren }
    })
    // 하위 있는 항목은 보이는 하위가 있을 때, 하위 없는 상위(큰) 메뉴는 역할 허용 시 노출
    .filter(item => (item.children ? item.children.length > 0 : item.roles.includes(role.value)))
})

const isActive = (item: { name: string; path: string }) => {
  if (item.name === 'BOM 검토') {
    return route.path.startsWith('/bom-review')
  }
  if (item.name === 'RFQ 내역') {
    return route.path.startsWith('/rfq-history')
  }
  if (item.name === 'PCB 검토') {
    return route.path.startsWith('/pcb-review')
  }
  if (item.name === 'BOM 발주') {
    return route.path.startsWith('/shop-order') || route.path.startsWith('/bom-order')
  }
  if (item.name === '발주 내역') {
    return route.path.startsWith('/purchase-order-history')
  }
  // PCB 물류/선적은 입고/출고(하위) 경로까지 활성으로 묶는다
  if (item.path === '/pcb-shipment-tracking') {
    return route.path.startsWith('/pcb-shipment')
  }
  // 나머지는 자기 path prefix 매칭
  return route.path.startsWith(item.path)
}

const isParentActive = (item: MenuItem) => {
  return isActive(item) || (item.children?.some((c) => isActive(c)) ?? false)
}

// PCB '내 차례(처리할 것)' 배지 — 메뉴 path 키 카운트 맵(견적/발주/물류 통합). 백엔드 단일 소스.
// turn = 주 배지(처리할 차례), pool = 보조 배지(묶을 수 있는 미배치, 보내는측 물류 전용)
const searchServerUrl = import.meta.env.VITE_SEARCH_SERVER_URL
const pcbTurnCounts = ref<Record<string, number>>({})
const pcbPoolCounts = ref<Record<string, number>>({})
const fetchPcbMyTurnCounts = async () => {
  try {
    const res = await authFetch(`${searchServerUrl}/api/pcb/myTurnCounts`)
    const json: { result: boolean; data?: { turn?: Record<string, number>; pool?: Record<string, number> } } = await res.json()
    pcbTurnCounts.value = json.result && json.data?.turn ? json.data.turn : {}
    pcbPoolCounts.value = json.result && json.data?.pool ? json.data.pool : {}
  } catch {
    pcbTurnCounts.value = {}
    pcbPoolCounts.value = {}
  }
}
// 뱃지 수 — 하위(손자) 있는 항목은 합계, 잎은 자기 path 카운트
const badgeOf = (counts: Record<string, number>, item: { path: string; children?: { path: string }[] }): number => {
  if (item.children?.length) {
    return item.children.reduce((sum, c) => sum + (counts[c.path] ?? 0), 0)
  }
  return counts[item.path] ?? 0
}
const menuBadge = (item: { path: string; children?: { path: string }[] }): number => badgeOf(pcbTurnCounts.value, item)
const poolBadge = (item: { path: string; children?: { path: string }[] }): number => badgeOf(pcbPoolCounts.value, item)
// PCB 모드 진입·라우트 변경(전이 후 재집계) 시 갱신
watch(
  () => [mode.value, route.path] as const,
  () => {
    if (mode.value === 'PCB') fetchPcbMyTurnCounts()
  },
  { immediate: true },
)
</script>

<template>
  <aside class="fixed left-0 top-0 h-screen w-60 border-r border-gray-200 bg-white flex flex-col dark:border-gray-700 dark:bg-gray-800">
    <div class="px-5 py-6">
      <router-link to="/" class="text-xl font-bold text-gray-900 tracking-tight dark:text-white">
        SmartBOM
      </router-link>
    </div>

    <nav class="flex-1 px-3">
      <ul class="space-y-1">
        <li v-for="item in menuItems" :key="item.name">
          <!-- 하위 메뉴가 있는 항목 -->
          <template v-if="item.children">
            <router-link
              :to="item.children?.[0]?.path ?? item.path"
              class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
              :class="isParentActive(item)
                ? 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-white'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white'"
            >
              <font-awesome-icon :icon="item.icon" class="h-5 w-5 shrink-0" />
              {{ item.name }}
            </router-link>

            <!-- 하위 메뉴 (항상 표시) -->
            <ul class="mt-1 ml-4 space-y-0.5 border-l border-gray-200 pl-3 dark:border-gray-600">
              <li v-for="child in item.children" :key="child.name">
                <router-link
                  :to="child.children?.length ? child.children[0].path : child.path"
                  class="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors"
                  :class="isActive(child)
                    ? 'font-medium text-gray-900 bg-gray-50 dark:text-white dark:bg-gray-700/50'
                    : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-700/50'"
                >
                  <font-awesome-icon :icon="child.icon" class="h-3.5 w-3.5 shrink-0" />
                  {{ child.name }}
                  <span v-if="menuBadge(child) > 0 || poolBadge(child) > 0" class="ml-auto flex items-center gap-1">
                    <span
                      v-if="menuBadge(child) > 0"
                      class="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white"
                      title="처리할 차례"
                    >{{ menuBadge(child) }}</span>
                    <span
                      v-if="poolBadge(child) > 0"
                      class="rounded-full bg-teal-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white"
                      title="묶을 수 있는 미배치(입고완료)"
                    >{{ poolBadge(child) }}</span>
                  </span>
                </router-link>

                <!-- 3단계 하위 (예: 물류/선적 > 입고/출고) -->
                <ul v-if="child.children?.length" class="mt-0.5 ml-3 space-y-0.5 border-l border-gray-200 pl-2.5 dark:border-gray-600">
                  <li v-for="gc in child.children" :key="gc.name">
                    <router-link
                      :to="gc.path"
                      class="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] transition-colors"
                      :class="isActive(gc)
                        ? 'font-medium text-gray-900 bg-gray-50 dark:text-white dark:bg-gray-700/50'
                        : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-700/50'"
                    >
                      <font-awesome-icon :icon="gc.icon" class="h-3.5 w-3.5 shrink-0" />
                      {{ gc.name }}
                      <span v-if="menuBadge(gc) > 0 || poolBadge(gc) > 0" class="ml-auto flex items-center gap-1">
                        <span
                          v-if="menuBadge(gc) > 0"
                          class="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white"
                          title="처리할 차례"
                        >{{ menuBadge(gc) }}</span>
                        <span
                          v-if="poolBadge(gc) > 0"
                          class="rounded-full bg-teal-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white"
                          title="묶을 수 있는 미배치(입고완료)"
                        >{{ poolBadge(gc) }}</span>
                      </span>
                    </router-link>
                  </li>
                </ul>
              </li>
            </ul>
          </template>

          <!-- 하위 메뉴 없는 항목 -->
          <router-link
            v-else
            :to="item.path"
            class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
            :class="isActive(item)
              ? 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-white'
              : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white'"
          >
            <font-awesome-icon :icon="item.icon" class="h-5 w-5 shrink-0" />
            {{ item.name }}
          </router-link>
        </li>
      </ul>
    </nav>
  </aside>
</template>
