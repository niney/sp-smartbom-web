import { createRouter, createWebHistory } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import { ensureAuth } from '../services/authService'
import { useCurrentUser } from '../composables/useCurrentUser'
import { ROLE_DEFAULT_ROUTE } from '../types/auth'

const router = createRouter({
  history: createWebHistory('/smartbom/'),
  routes: [
    {
      path: '/access-denied',
      name: 'AccessDenied',
      component: () => import('../views/AccessDenied.vue'),
    },
    {
      path: '/',
      component: DefaultLayout,
      children: [
        {
          path: '',
          redirect: '/bom-review',
        },
        {
          path: 'bom-review',
          name: 'BomReviewList',
          component: () => import('../views/BomReviewList.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'bom-review/:itId',
          name: 'BomReview',
          component: () => import('../views/BomReview.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'pcb-review',
          name: 'PcbReview',
          component: () => import('../views/PcbReview.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'pcb-review/:itId',
          name: 'PcbReviewDetail',
          component: () => import('../views/PcbReviewDetail.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'pcb-shop-order',
          name: 'PcbShopOrder',
          component: () => import('../views/PcbShopOrder.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'pcb-purchase-order-history',
          name: 'PcbPurchaseOrderHistory',
          component: () => import('../views/PcbPurchaseOrderHistory.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'pcb-purchase-order-history/:id',
          name: 'PcbPurchaseOrderDetail',
          component: () => import('../views/PcbPurchaseOrderDetail.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'pcb-shipment-tracking',
          name: 'PcbShipmentTracking',
          component: () => import('../views/PcbShipmentTracking.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'pcb-rfq-history',
          name: 'PcbRfqHistory',
          component: () => import('../views/PcbRfqHistory.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'pcb-rfq-history/:id',
          name: 'PcbRfqDetail',
          component: () => {
            const { role } = useCurrentUser()
            return role.value === 'MASTER_DEALER'
              ? import('../views/PcbRfqDetailMaster.vue')
              : import('../views/PcbRfqDetail.vue')
          },
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'order',
          name: 'OrderManagement',
          component: () => import('../views/OrderManagement.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        // 설정 — BOM/PCB 모드와 무관한 전역 관리자 설정 (TopBar 톱니바퀴로 진입)
        {
          path: 'settings',
          redirect: '/settings/exchange-rate',
        },
        {
          path: 'settings/exchange-rate',
          name: 'SettingsExchangeRate',
          component: () => import('../views/ExchangeRateSetting.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'settings/partner-currency',
          name: 'SettingsPartnerCurrency',
          component: () => import('../views/PartnerCurrencySetting.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'settings/master-dealer-partners',
          name: 'SettingsMasterDealerPartners',
          component: () => import('../views/MasterDealerPartners.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'shop-order',
          name: 'ShopOrderList',
          component: () => import('../views/ShopOrderList.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'bom-order/:odId/:itId',
          name: 'BomOrder',
          component: () => import('../views/BomOrder.vue'),
          meta: { requiredRoles: ['ADMIN'] },
        },
        {
          path: 'purchase-order-history',
          name: 'PurchaseOrderHistory',
          component: () => {
            const { role } = useCurrentUser()
            return role.value === 'ADMIN'
              ? import('../views/PurchaseOrderHistory.vue')
              : import('../views/PurchaseOrderHistoryPartner.vue')
          },
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'purchase-order-history/:itId',
          name: 'PurchaseOrderDetail',
          component: () => {
            const { role } = useCurrentUser()
            return role.value === 'MASTER_DEALER'
              ? import('../views/PurchaseOrderDetailMaster.vue')
              : import('../views/PurchaseOrderDetail.vue')
          },
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'purchase-order-history/:itId/comparison',
          name: 'PurchaseOrderComparison',
          component: () => import('../views/PurchaseOrderComparison.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'shipment-tracking',
          name: 'ShipmentTracking',
          component: () => import('../views/ShipmentTracking.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'rfq-history',
          name: 'RfqHistory',
          component: () => {
            const { role } = useCurrentUser()
            return role.value === 'ADMIN'
              ? import('../views/RfqHistory.vue')
              : import('../views/RfqHistoryPartner.vue')
          },
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'rfq-history/:id',
          name: 'RfqDetail',
          component: () => {
            const { role } = useCurrentUser()
            return role.value === 'MASTER_DEALER'
              ? import('../views/RfqDetailMaster.vue')
              : import('../views/RfqDetail.vue')
          },
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          path: 'rfq-history/:id/comparison',
          name: 'QuoteComparison',
          component: () => import('../views/QuoteComparison.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      redirect: '/',
    },
  ],
})

router.beforeEach(async (to) => {
  await ensureAuth()

  const { role, loadUser } = useCurrentUser()
  loadUser()

  if (to.name === 'AccessDenied') {
    return role.value === 'GENERAL' ? true : { path: ROLE_DEFAULT_ROUTE[role.value], replace: true }
  }

  const requiredRoles = to.meta.requiredRoles
  if (!requiredRoles || requiredRoles.length === 0) {
    return { path: ROLE_DEFAULT_ROUTE[role.value], replace: true }
  }
  if (requiredRoles.includes(role.value)) return true

  return { path: ROLE_DEFAULT_ROUTE[role.value], replace: true }
})

export default router
