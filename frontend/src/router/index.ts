import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import CrossModulePanel from '@/views/CrossModulePanel.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/cross-module', name: 'cross-module', component: CrossModulePanel },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
    // 兼容按登记编号的路径式深链，例如 /route/R-18（编号身份不丢、不滑到其他登记）。
    {
      path: '/:moduleKey/:regNo',
      name: 'module-reg',
      component: WorkbenchView,
      props: (route) => ({ moduleKey: String(route.params.moduleKey), regNo: String(route.params.regNo) }),
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router