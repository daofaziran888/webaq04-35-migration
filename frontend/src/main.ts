import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import './styles/global.css'

// 兼容旧的 hash 形式深链（例如 http://host/#/route?reg=R-18）：
// 在路由启动前把 hash 目标改写为 history 路径，保证登记编号身份不丢。
if (typeof window !== 'undefined' && window.location.hash.startsWith('#/')) {
  const target = window.location.hash.slice(1)
  if (target && target !== '/') {
    window.history.replaceState(null, '', target)
  }
}

const app = createApp(App)
app.use(router)
app.mount('#app')
