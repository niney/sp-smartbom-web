import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import router from './router'

import { library } from '@fortawesome/fontawesome-svg-core'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { faFileInvoiceDollar, faFileInvoice, faListCheck, faFileLines, faScaleBalanced, faCartShopping, faChevronDown, faTruck, faMagnifyingGlass, faClipboardList, faCircleUser, faArrowRightFromBracket, faLock, faShip, faFlask, faSitemap, faGear, faMoneyBillTransfer, faCoins, faScrewdriverWrench, faRotateLeft, faBoxArchive, faPlus } from '@fortawesome/free-solid-svg-icons'

library.add(faFileInvoiceDollar, faFileInvoice, faListCheck, faFileLines, faScaleBalanced, faCartShopping, faChevronDown, faTruck, faMagnifyingGlass, faClipboardList, faCircleUser, faArrowRightFromBracket, faLock, faShip, faFlask, faSitemap, faGear, faMoneyBillTransfer, faCoins, faScrewdriverWrench, faRotateLeft, faBoxArchive, faPlus)

createApp(App)
  .component('font-awesome-icon', FontAwesomeIcon)
  .use(router)
  .mount('#app')
