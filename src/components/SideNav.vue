<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()

const menuItems = [
  { name: '견적관리', path: '/quote', icon: 'file-invoice-dollar' },
  { name: 'BOM 검토', path: '/quote', icon: 'list-check' },
  { name: 'RFQ 내역', path: '/rfq-history', icon: 'file-lines' },
  { name: '견적 비교', path: '/rfq-history', icon: 'scale-balanced' },
  { name: '발주', path: '/order', icon: 'cart-shopping' },
]

const isActive = (item: typeof menuItems[number]) => {
  if (item.name === 'BOM 검토') {
    return route.path.startsWith('/bom-review')
  }
  if (item.name === '견적 비교') {
    return route.path.includes('/comparison')
  }
  if (item.name === 'RFQ 내역') {
    return route.path.startsWith('/rfq-history') && !route.path.includes('/comparison')
  }
  if (item.name === '견적관리') {
    return route.path === '/quote'
  }
  return route.path.startsWith(item.path)
}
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
          <router-link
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
