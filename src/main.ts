import { createApp } from 'vue'
import './style.css'
import App from './App.vue'

const isDevRedirect = new URLSearchParams(window.location.search).get('dev') === '1'
const isDevComponentPage = import.meta.env.DEV
  && (isDevRedirect || window.location.pathname.replace(/\/+$/, '').endsWith('/dev'))

if (isDevComponentPage) {
  if (isDevRedirect) {
    window.history.replaceState(null, '', new URL('dev', window.location.href))
  }
  document.title = 'Componenten · Watchtower'
  import('./components/DevComponentPage.vue').then(({ default: DevComponentPage }) => {
    createApp(DevComponentPage).mount('#app')
  })
} else {
  createApp(App).mount('#app')
}
