import { createRouter, createWebHistory } from 'vue-router'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import { ensureAuth } from '../services/authService'
import { useCurrentUser } from '../composables/useCurrentUser'
import { useAppMode } from '../composables/useAppMode'
import { defaultRouteFor } from '../types/auth'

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
          // 첫 진입: 마지막 앱 모드(BOM/PCB) + 역할에 맞는 기본 화면으로.
          // 토큰 미확보(새 탭) 시점엔 역할이 GENERAL → /access-denied 로 가지만,
          // beforeEach 의 ensureAuth 이후 역할이 확정되어 올바른 화면으로 재교정된다.
          path: '',
          redirect: () => {
            const { role } = useCurrentUser()
            const { mode } = useAppMode()
            return defaultRouteFor(role.value, mode.value)
          },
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
          // 협력사/관리자 전용 — MD는 입고/출고로 분리된 별도 라우트 사용
          meta: { requiredRoles: ['ADMIN', 'PARTNER'] },
        },
        {
          // MD 입고 — 하위에서 받기(받는측). 풀 없음, 입고 그룹 수령확인(배송완료) 처리
          path: 'pcb-shipment-inbound',
          name: 'PcbShipmentInbound',
          component: () => import('../views/PcbShipmentTracking.vue'),
          props: { track: 'inbound' },
          meta: { requiredRoles: ['MASTER_DEALER'] },
        },
        {
          // MD 출고 — 관리자에 보내기(보내는측). 입고 배송완료된 발주서만 풀에 노출
          path: 'pcb-shipment-outbound',
          name: 'PcbShipmentOutbound',
          component: () => import('../views/PcbShipmentTracking.vue'),
          props: { track: 'outbound' },
          meta: { requiredRoles: ['MASTER_DEALER'] },
        },
        {
          // MD 중계 물류(읽기전용) — 내가 중개(parent=나)한 발주서가 담긴 그룹 열람. receiver=0 평탄화로 parent 기반 조회.
          path: 'pcb-shipment-relay',
          name: 'PcbShipmentRelay',
          component: () => import('../views/PcbShipmentTracking.vue'),
          props: { relay: true },
          meta: { requiredRoles: ['MASTER_DEALER'] },
        },
        {
          // PCB A/S 재발주 — 접수/회신/진행 (역할 분기는 컴포넌트 내부)
          path: 'pcb-as',
          name: 'PcbAsCase',
          component: () => import('../views/PcbAsCase.vue'),
          meta: { requiredRoles: ['ADMIN', 'MASTER_DEALER', 'PARTNER'] },
        },
        {
          // 물류/선적 완료 건 아카이브
          path: 'pcb-completed',
          name: 'PcbCompleted',
          component: () => import('../views/PcbCompleted.vue'),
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
  const { mode } = useAppMode()

  if (to.name === 'AccessDenied') {
    return role.value === 'GENERAL' ? true : { path: defaultRouteFor(role.value, mode.value), replace: true }
  }

  const requiredRoles = to.meta.requiredRoles
  if (!requiredRoles || requiredRoles.length === 0) {
    return { path: defaultRouteFor(role.value, mode.value), replace: true }
  }
  if (requiredRoles.includes(role.value)) return true

  return { path: defaultRouteFor(role.value, mode.value), replace: true }
})

// 라우트 → 앱 모드 동기화: 어떤 경로로 진입하든(첫 진입·새로고침·북마크) 실제 페이지와
// TopBar 칩/SideNav 메뉴의 모드가 어긋나지 않도록 현재 경로 기준으로 모드를 재교정한다.
router.afterEach((to) => {
  const { setMode } = useAppMode()
  if (to.path.startsWith('/settings')) return // 설정은 모드 무관 — 유지
  if (to.path.startsWith('/pcb-')) setMode('PCB')
  else if (to.name && to.name !== 'AccessDenied' && to.name !== 'NotFound') setMode('BOM')
})

export default router
