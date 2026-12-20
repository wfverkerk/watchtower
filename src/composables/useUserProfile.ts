import { ref, watch, type Ref } from 'vue'
import { isAppLocale, saveLocale, type AppLocale } from '../i18n/useLocale'
import { clearDurableStorage } from '../services/durableStorage'
import { reportError } from '../services/logger'
import { resetLocalData } from '../services/resetLocalData'
import { loadUserProfile, saveUserProfile, type UserProfile } from '../services/userProfile'

type Translate = (key: string, params?: Record<string, string | number>) => string

interface UserProfileOptions {
  load?: () => UserProfile | null
  persist?: (profile: UserProfile) => void
  persistLocale?: (locale: AppLocale) => void
  clearDurable?: () => Promise<void>
  resetStorage?: (storage: Storage) => void
  confirmReset?: () => boolean
  reload?: () => void
  localStorage?: Storage
  sessionStorage?: Storage
}

export function useUserProfile(locale: Ref<AppLocale>, t: Translate, options: UserProfileOptions = {}) {
  const userProfile = ref<UserProfile | null>(null)
  const userProfileOpen = ref(false)
  const userProfileError = ref('')
  const load = options.load ?? loadUserProfile
  const persist = options.persist ?? saveUserProfile
  const persistLocale = options.persistLocale ?? saveLocale
  const clearDurable = options.clearDurable ?? clearDurableStorage
  const resetStorage = options.resetStorage ?? resetLocalData
  const confirmReset = options.confirmReset ?? (() => window.confirm(t('userProfile.resetConfirm')))
  const reload = options.reload ?? (() => window.location.reload())
  const localStorage = options.localStorage ?? window.localStorage
  const sessionStorage = options.sessionStorage ?? window.sessionStorage

  try {
    userProfile.value = load()
    userProfileOpen.value = userProfile.value === null
    if (userProfile.value) locale.value = userProfile.value.locale
  } catch (error) {
    reportError('Failed to load user preferences.', error)
    userProfileError.value = t('errors.loadUserProfile')
    userProfileOpen.value = true
  }

  function saveUserPreferences(profile: UserProfile) {
    try {
      persistLocale(profile.locale)
      persist(profile)
      userProfile.value = profile
      locale.value = profile.locale
      userProfileOpen.value = false
      userProfileError.value = ''
    } catch (error) {
      reportError('Failed to save user preferences.', error)
      userProfileError.value = t('errors.saveUserProfile')
    }
  }

  function previewProfileLocale(value: AppLocale) {
    locale.value = value
  }

  function cancelUserProfileEdit() {
    userProfileOpen.value = false
    if (userProfile.value) locale.value = userProfile.value.locale
  }

  async function resetApp() {
    if (!confirmReset()) return
    try {
      resetStorage(localStorage)
      resetStorage(sessionStorage)
      await clearDurable()
      reload()
    } catch (error) {
      reportError('Failed to reset local app data.', error)
      userProfileError.value = t('userProfile.resetError')
    }
  }

  watch(
    locale,
    (value) => {
      const activeLocale = isAppLocale(value) ? value : 'nl'
      document.documentElement.lang = activeLocale
      document.title = t('app.title')
      document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.metaDescription'))
    },
    { immediate: true },
  )

  return {
    userProfile,
    userProfileOpen,
    userProfileError,
    saveUserPreferences,
    previewProfileLocale,
    cancelUserProfileEdit,
    resetApp,
  }
}
