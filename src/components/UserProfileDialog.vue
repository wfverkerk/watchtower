<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { appLocales, localeFlags, localeLabels, type AppLocale } from '../i18n/types'
import { useLocale } from '../i18n/useLocale'
import type { UserProfile } from '../services/userProfile'
import type { ZoebasTeam } from '../services/zoebasTeams'
import BaseDialog from './BaseDialog.vue'
import DialogHeader from './DialogHeader.vue'
import AppButton from './ui/AppButton.vue'

const props = defineProps<{
  profile: UserProfile | null
  teams: ZoebasTeam[]
  error: string
  theme: 'light' | 'dark'
  isAdmin?: boolean
}>()

const emit = defineEmits<{
  cancel: []
  save: [profile: UserProfile]
  localeChange: [locale: AppLocale]
  themeChange: [theme: 'light' | 'dark']
  reset: []
  coachLogin: []
  admin: []
}>()

const { t, locale } = useLocale()
const buildId = __BUILD_ID__
const name = ref(props.profile?.name ?? '')
const description = ref(props.profile?.description ?? '')
const selectedLocale = ref<AppLocale>(props.profile?.locale ?? locale.value)
const keepScreenAwake = ref(props.profile?.keepScreenAwake ?? true)
const expertMode = ref(props.profile?.expertMode ?? false)
const databasePlayerNames = computed(() => [...new Set(props.teams.flatMap((team) => team.playerNames).filter(Boolean))])
const examplePlayerName = ref('')
const canSave = computed(() => name.value.trim().length > 0)

watch(databasePlayerNames, (playerNames) => {
  if (!examplePlayerName.value && playerNames.length) {
    examplePlayerName.value = playerNames[Math.floor(Math.random() * playerNames.length)]
  }
}, { immediate: true })

const descriptionPlaceholder = computed(() => examplePlayerName.value
  ? t('userProfile.descriptionPlaceholder', { playerName: examplePlayerName.value })
  : t('userProfile.descriptionPlaceholderFallback'))

function save() {
  if (!canSave.value) return
  emit('save', {
    name: name.value.trim(),
    description: description.value.trim(),
    locale: selectedLocale.value,
    keepScreenAwake: keepScreenAwake.value,
    expertMode: expertMode.value,
  })
}
</script>

<template>
  <BaseDialog
    :variant="profile ? 'standard' : 'page'"
    :size="profile ? 'lg' : 'wide'"
    :dialog-class="`user-profile-dialog flex flex-col gap-3 overflow-y-auto ${profile ? 'user-profile-modal max-h-[min(700px,calc(100dvh-36px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]' : 'user-profile-onboarding w-[min(100%,760px)]'}`"
    :modal="!!profile"
    :close-on-escape="!!profile"
    labelledby="user-profile-title"
    @close="emit('cancel')"
  >
      <DialogHeader title-id="user-profile-title" :title="t(profile ? 'userProfile.editTitle' : 'userProfile.welcomeTitle')" :close-label="profile ? t('userProfile.cancel') : undefined" @close="emit('cancel')" />
      <form class="user-profile-form flex flex-col gap-3 [&_.match-sync-field_small]:text-[11px] [&_.match-sync-field_small]:font-normal [&_.match-sync-field_small]:text-muted [&_.match-sync-field_small]:italic" @submit.prevent="save">
        <label class="match-sync-field">
          <span>{{ t('userProfile.name') }}</span>
          <input v-model="name" type="text" maxlength="60" autocomplete="name" :placeholder="t('userProfile.namePlaceholder')">
        </label>

        <label class="match-sync-field">
          <span>{{ t('userProfile.descriptionLabel') }} <small>{{ t('userProfile.optional') }}</small></span>
          <input v-model="description" type="text" maxlength="120" :placeholder="descriptionPlaceholder">
        </label>

        <fieldset class="profile-language-options m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend class="mb-1.5 text-[11px] font-semibold text-ink">{{ t('userProfile.language') }}</legend>
          <label v-for="language in appLocales" :key="language" class="profile-language-option inline-flex min-h-[38px] cursor-pointer items-center gap-[7px] rounded-[7px] border border-line bg-panel px-2.5 py-[7px] text-xs text-ink has-checked:border-orange has-checked:bg-[color-mix(in_srgb,var(--orange)_8%,var(--panel))] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#f26a3655]">
            <input
              v-model="selectedLocale"
              class="sr-only"
              type="radio"
              name="profile-language"
              :value="language"
              @change="emit('localeChange', language)"
            >
            <span class="profile-language-flag text-base" aria-hidden="true">{{ localeFlags[language] }}</span>
            <span>{{ localeLabels[language] }}</span>
          </label>
        </fieldset>

        <fieldset class="profile-language-options m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend class="mb-1.5 text-[11px] font-semibold text-ink">{{ t('userProfile.appearance') }}</legend>
          <label v-for="option in (['light', 'dark'] as const)" :key="option" class="profile-language-option inline-flex min-h-[38px] cursor-pointer items-center gap-[7px] rounded-[7px] border border-line bg-panel px-2.5 py-[7px] text-xs text-ink has-checked:border-orange has-checked:bg-[color-mix(in_srgb,var(--orange)_8%,var(--panel))] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#f26a3655]">
            <input
              class="sr-only"
              type="radio"
              name="profile-theme"
              :value="option"
              :checked="theme === option"
              @change="emit('themeChange', option)"
            >
            <svg v-if="option === 'light'" class="profile-theme-icon size-4 fill-none stroke-current" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
            </svg>
            <svg v-else class="profile-theme-icon size-4 fill-none stroke-current" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
            </svg>
            <span>{{ t(option === 'light' ? 'userProfile.light' : 'userProfile.dark') }}</span>
          </label>
        </fieldset>

        <label v-if="profile" class="profile-screen-setting flex items-start gap-2 text-[11px] text-ink [&_input]:mt-px [&_input]:accent-orange">
          <input v-model="keepScreenAwake" type="checkbox">
          <span class="grid gap-[3px] [&_small]:text-[11px] [&_small]:leading-[1.4] [&_small]:text-muted">
            <strong>{{ t('userProfile.keepScreenAwake') }}</strong>
            <small>{{ t('userProfile.keepScreenAwakeHint') }}</small>
          </span>
        </label>

        <label class="profile-screen-setting flex items-start gap-2 text-[11px] text-ink [&_input]:mt-px [&_input]:accent-orange">
          <input v-model="expertMode" type="checkbox">
          <span class="grid gap-[3px] [&_small]:text-[11px] [&_small]:leading-[1.4] [&_small]:text-muted">
            <strong>{{ t('userProfile.expertMode') }}</strong>
            <small>{{ t('userProfile.expertModeHint') }}</small>
          </span>
        </label>

        <p class="profile-install-note m-0 text-[11px] leading-[1.4] text-muted">{{ t('userProfile.installStorageNote') }}</p>
        <AppButton v-if="profile" @click="emit('coachLogin')">{{ t('statistics.coachLogin') }}</AppButton>
        <AppButton v-if="profile && isAdmin" @click="emit('admin')">{{ t('userProfile.adminDashboard') }}</AppButton>

        <p v-if="error" class="match-sync-error" role="alert">{{ error }}</p>
        <button v-if="profile" class="user-profile-reset self-start border-0 bg-transparent px-0 py-1.5 text-[11px] text-muted underline underline-offset-2" type="button" @click="emit('reset')">{{ t('userProfile.reset') }}</button>
        <p v-if="profile" class="profile-build-id m-0 break-anywhere text-[11px] text-muted">{{ t('userProfile.buildVersion') }}: {{ buildId }}</p>
        <footer class="user-profile-footer flex justify-end gap-2">
          <AppButton v-if="profile" @click="emit('cancel')">{{ t('userProfile.cancel') }}</AppButton>
          <AppButton variant="primary" type="submit" :disabled="!canSave">
            {{ t(profile ? 'userProfile.save' : 'userProfile.continue') }}
          </AppButton>
        </footer>
      </form>
  </BaseDialog>
</template>
