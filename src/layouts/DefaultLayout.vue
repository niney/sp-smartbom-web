<script setup lang="ts">
import SideNav from '../components/SideNav.vue'
import TopBar from '../components/TopBar.vue'
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900">
    <SideNav />
    <div class="ml-60">
      <TopBar />
      <main>
        <router-view />
      </main>
    </div>
  </div>
</template>
