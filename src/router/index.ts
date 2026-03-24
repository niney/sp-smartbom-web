import { createRouter, createWebHistory } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import { ensureAuth } from '../services/authService'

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
        {
          path: 'bom-review',
          name: 'BomReviewList',
          component: () => import('../views/BomReviewList.vue'),
        },
        {
          path: 'bom-review/:itId',
          name: 'BomReview',
          component: () => import('../views/BomReview.vue'),
        },
        {
          path: 'order',
          name: 'OrderManagement',
          component: () => import('../views/OrderManagement.vue'),
        },
        {
          path: 'shop-order',
          name: 'ShopOrderList',
          component: () => import('../views/ShopOrderList.vue'),
        },
        {
          path: 'bom-order/:odId/:itId',
          name: 'BomOrder',
          component: () => import('../views/BomOrder.vue'),
        },
        {
          path: 'purchase-order-history',
          name: 'PurchaseOrderHistory',
          component: () => import('../views/PurchaseOrderHistory.vue'),
        },
        {
          path: 'purchase-order-history/:itId',
          name: 'PurchaseOrderDetail',
          component: () => import('../views/PurchaseOrderDetail.vue'),
        },
        {
          path: 'purchase-order-history/:itId/comparison',
          name: 'PurchaseOrderComparison',
          component: () => import('../views/PurchaseOrderComparison.vue'),
        },
        {
          path: 'rfq-history',
          name: 'RfqHistory',
          component: () => import('../views/RfqHistory.vue'),
        },
        {
          path: 'rfq-history/:id',
          name: 'RfqDetail',
          component: () => import('../views/RfqDetail.vue'),
        },
        {
          path: 'rfq-history/:id/comparison',
          name: 'QuoteComparison',
          component: () => import('../views/QuoteComparison.vue'),
        },
      ],
    },
  ],
})

router.beforeEach(async () => {
  await ensureAuth()
})

export default router
