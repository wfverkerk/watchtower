import { onMounted, ref, type Ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { reportError } from '../services/logger'

type UpdateServiceWorker = (reloadPage?: boolean) => Promise<void>

interface PwaUpdatesOptions {
  production?: boolean
  register?: typeof registerSW
  reload?: () => void
  serviceWorkerSupported?: () => boolean
}

export function usePwaUpdates(updateBlocked: Readonly<Ref<boolean>>, options: PwaUpdatesOptions = {}) {
  const updateAvailable = ref(false)
  const offlineSetupError = ref(false)
  const production = options.production ?? import.meta.env.PROD
  const register = options.register ?? registerSW
  const reload = options.reload ?? (() => window.location.reload())
  const serviceWorkerSupported = options.serviceWorkerSupported ?? (() => 'serviceWorker' in navigator)
  let updateActivated = false
  let updateRequested = false
  let updateServiceWorker: UpdateServiceWorker | undefined

  onMounted(() => {
    if (!production) return
    if (!serviceWorkerSupported()) {
      reportError('Service workers are unavailable; offline startup cannot be prepared.')
      offlineSetupError.value = true
      return
    }
    updateServiceWorker = register({
      onNeedRefresh() {
        updateAvailable.value = true
      },
      onNeedReload() {
        updateActivated = true
        if (updateRequested && !updateBlocked.value) reload()
        else updateAvailable.value = true
      },
      onOfflineReady() {
        offlineSetupError.value = false
      },
      onRegisterError(error) {
        reportError('Failed to register the offline app.', error)
        offlineSetupError.value = true
      },
      onRegisteredSW(_url, registration) {
        const installing = registration?.installing
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'redundant' && !registration?.active) {
            reportError('Failed to install the offline app.')
            offlineSetupError.value = true
          }
        })
      },
    })
  })

  async function updateApp() {
    if (updateBlocked.value || !updateServiceWorker) return
    try {
      if (updateActivated) {
        reload()
        return
      }
      updateRequested = true
      await updateServiceWorker(true)
    } catch (error) {
      updateRequested = false
      reportError('Failed to update the offline app.', error)
      offlineSetupError.value = true
    }
  }

  return { updateAvailable, offlineSetupError, updateApp }
}
