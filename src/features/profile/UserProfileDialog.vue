<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { errorMessage } from '../../domain/guards'
import { appLocales, localeFlags, localeLabels, type AppLocale } from '../../i18n/types'
import { useLocale } from '../../i18n/useLocale'
import type { UserProfile } from '../../services/userProfile'
import { hasVideoReplayAccess, lockVideoReplay, unlockVideoReplay } from '../../services/videoReplay'
import type { ZoebasTeam } from '../../services/zoebasTeams'
import BaseDialog from '../../ui/BaseDialog.vue'
import DialogHeader from '../../ui/DialogHeader.vue'
import AppButton from '../../ui/AppButton.vue'

const props = defineProps<{
  profile: UserProfile | null
  teams: ZoebasTeam[]
  error: string
  theme: 'light' | 'dark'
}>()

const emit = defineEmits<{
  cancel: []
  save: [profile: UserProfile]
  localeChange: [locale: AppLocale]
  themeChange: [theme: 'light' | 'dark']
  reset: []
  replayUnlocked: []
  replayLocked: []
}>()

const { t, locale } = useLocale()
const buildId = __BUILD_ID__
const name = ref(props.profile?.name ?? '')
const description = ref(props.profile?.description ?? '')
const selectedLocale = ref<AppLocale>(props.profile?.locale ?? locale.value)
const keepScreenAwake = ref(props.profile?.keepScreenAwake ?? true)
const expertMode = ref(props.profile?.expertMode ?? false)
const replayPassword = ref('')
const replayUnlocked = ref(hasVideoReplayAccess())
const replayBusy = ref(false)
const replayError = ref('')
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

async function unlockReplay() {
  if (replayBusy.value || !replayPassword.value) return
  replayBusy.value = true
  replayError.value = ''
  try {
    await unlockVideoReplay(replayPassword.value)
    replayUnlocked.value = true
    replayPassword.value = ''
    emit('replayUnlocked')
  } catch (reason) {
    replayError.value = errorMessage(reason).includes('Invalid video replay password')
      ? t('videoReplay.invalidPassword')
      : errorMessage(reason)
  } finally {
    replayBusy.value = false
  }
}

function lockReplay() {
  lockVideoReplay()
  replayUnlocked.value = false
  replayPassword.value = ''
  replayError.value = ''
  emit('replayLocked')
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
          <label v-for="language in appLocales" :key="language" class="profile-language-option ui-selection-label">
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
          <label v-for="option in (['light', 'dark'] as const)" :key="option" class="profile-language-option ui-selection-label">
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

        <fieldset v-if="profile" class="grid gap-2 border-0 p-0">
          <legend class="mb-1 text-[11px] font-semibold text-ink">{{ t('videoReplay.settingsTitle') }}</legend>
          <p class="m-0 text-[11px] leading-[1.4] text-muted">{{ t('videoReplay.settingsHint') }}</p>
          <p v-if="replayUnlocked" class="m-0 text-[11px] font-semibold text-green-700" role="status">{{ t('videoReplay.unlocked') }}</p>
          <div v-else class="flex flex-wrap items-end gap-2">
            <label class="match-sync-field flex-1">{{ t('videoReplay.password') }}
              <input v-model="replayPassword" type="password" autocomplete="off" @keydown.enter.prevent="unlockReplay">
            </label>
            <AppButton :disabled="replayBusy || !replayPassword" @click="unlockReplay">{{ t('videoReplay.unlock') }}</AppButton>
          </div>
          <AppButton v-if="replayUnlocked" class="self-start" @click="lockReplay">{{ t('videoReplay.lock') }}</AppButton>
          <p v-if="replayError" class="match-sync-error" role="alert">{{ replayError }}</p>
        </fieldset>

        <p class="profile-install-note m-0 text-[11px] leading-[1.4] text-muted">{{ t('userProfile.installStorageNote') }}</p>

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
