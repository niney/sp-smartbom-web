import { createRouter, createWebHistory } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'

const router = createRouter({
  history: createWebHistory('/smartbom/'),
  routes: [
    {
      path: '/',
      component: DefaultLayout,
      children: [
        {
          path: '',
          redirect: '/quote',
        },
        {
          path: 'quote',
          name: 'QuoteManagement',
          component: () => import('../views/QuoteManagement.vue'),
        },
      ],
    },
  ],
})

export default router
