import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { startUsageAnalytics, trackUsage } from './services/usageAnalytics'
import { loadAppCopyOverrides } from './services/appCopy'

startUsageAnalytics()
loadAppCopyOverrides()

const routeRedirect = new URLSearchParams(window.location.search).get('route')
if (routeRedirect) {
  window.history.replaceState(null, '', new URL(routeRedirect.replace(/^\/+/, ''), window.location.href))
}
const isDevRedirect = new URLSearchParams(window.location.search).get('dev') === '1'
const styleRedirect = new URLSearchParams(window.location.search).get('style') === '1'
const normalizedPath = window.location.pathname.replace(/\/+$/, '')
const isAdminPage = normalizedPath.endsWith('/admin')
const isDevComponentPage = import.meta.env.DEV
  && (isDevRedirect || normalizedPath.endsWith('/dev'))
const copyRedirect = new URLSearchParams(window.location.search).get('copy') === '1'
const isCopyPage = import.meta.env.DEV
  && (copyRedirect || normalizedPath.endsWith('/copy'))
const isStyleGuidePage = import.meta.env.DEV
  && (styleRedirect || normalizedPath.endsWith('/style'))

if (isAdminPage) {
  document.title = 'Beheer · Watchtower'
  import('./pages/AdminPage.vue').then(({ default: AdminPage }) => {
    createApp(AdminPage).mount('#app')
  })
} else if (isCopyPage) {
  if (copyRedirect) {
    window.history.replaceState(null, '', new URL('copy', window.location.href))
  }
  document.title = 'Copy · Watchtower'
  import('./dev/CopyPage.vue').then(({ default: CopyPage }) => {
    createApp(CopyPage).mount('#app')
  })
} else if (isStyleGuidePage) {
  if (styleRedirect) {
    window.history.replaceState(null, '', new URL('style', window.location.href))
  }
  document.title = 'Stijlgids · Watchtower'
  import('./dev/StyleGuidePage.vue').then(({ default: StyleGuidePage }) => {
    createApp(StyleGuidePage).mount('#app')
  })
} else if (isDevComponentPage) {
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
