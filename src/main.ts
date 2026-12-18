import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { startUsageAnalytics, trackUsage } from './services/usageAnalytics'

startUsageAnalytics()

const isDevRedirect = new URLSearchParams(window.location.search).get('dev') === '1'
const isDevComponentPage = import.meta.env.DEV
  && (isDevRedirect || window.location.pathname.replace(/\/+$/, '').endsWith('/dev'))

if (isDevComponentPage) {
  if (isDevRedirect) {
    window.history.replaceState(null, '', new URL('dev', window.location.href))
  }
  document.title = 'Componenten · Watchtower'
  import('./dev/DevComponentPage.vue').then(({ default: DevComponentPage }) => {
    createApp(DevComponentPage).mount('#app')
  })
} else {
  trackUsage('screen_view', { screen: 'app_start' })
  createApp(App).mount('#app')
}
