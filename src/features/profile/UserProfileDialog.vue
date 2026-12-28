<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { appLocales, localeFlags, localeLabels, type AppLocale } from '../../i18n/types'
import { useLocale } from '../../i18n/useLocale'
import type { UserProfile } from '../../services/userProfile'
import type { ZoebasTeam } from '../../services/zoebasTeams'
import type { ConnectionState } from '../../composables/useSupabaseConnection'
import ResponsiveSheet from '../../ui/ResponsiveSheet.vue'
import AppButton from '../../ui/AppButton.vue'

const props = defineProps<{
  profile: UserProfile | null
  teams: ZoebasTeam[]
  error: string
  connection: ConnectionState
  connectionLabel: string
  defaultExpertMode?: boolean
}>()

const emit = defineEmits<{
  cancel: []
  save: [profile: UserProfile]
  localeChange: [locale: AppLocale]
  reset: []
}>()

const { t, locale } = useLocale()
const buildId = __BUILD_ID__
const name = ref(props.profile?.name ?? '')
const description = ref(props.profile?.description ?? '')
const selectedLocale = ref<AppLocale>(props.profile?.locale ?? locale.value)
const keepScreenAwake = ref(props.profile?.keepScreenAwake ?? true)
const expertMode = ref(props.profile?.expertMode ?? props.defaultExpertMode ?? false)
const expertModeTouched = ref(false)
const databasePlayerNames = computed(() => [
  ...new Set(props.teams.flatMap((team) => team.playerNames).filter(Boolean)),
])
const examplePlayerName = ref('')
const canSave = computed(() => name.value.trim().length > 0)

watch(
  databasePlayerNames,
  (playerNames) => {
    if (!examplePlayerName.value && playerNames.length) {
      examplePlayerName.value = playerNames[Math.floor(Math.random() * playerNames.length)]
    }
  },
  { immediate: true },
)

watch(
  () => props.defaultExpertMode,
  (value) => {
    if (!props.profile && !expertModeTouched.value && typeof value === 'boolean') expertMode.value = value
  },
)

const descriptionPlaceholder = computed(() =>
  examplePlayerName.value
    ? t('userProfile.descriptionPlaceholder', { playerName: examplePlayerName.value })
    : t('userProfile.descriptionPlaceholderFallback'),
)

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
  <ResponsiveSheet
    :class="`user-profile-dialog ${profile ? 'user-profile-modal' : 'user-profile-onboarding'}`"
    :title="t(profile ? 'userProfile.editTitle' : 'userProfile.welcomeTitle')"
    :close-label="profile ? t('userProfile.cancel') : undefined"
    :close-on-backdrop="!!profile"
    :close-on-escape="!!profile"
    @close="emit('cancel')"
  >
    <form
      id="user-profile-form"
      class="user-profile-form flex flex-col gap-3 [&_.match-sync-field_small]:text-xs [&_.match-sync-field_small]:font-normal [&_.match-sync-field_small]:text-muted [&_.match-sync-field_small]:italic"
      @submit.prevent="save"
    >
      <label class="match-sync-field">
        <span>{{ t('userProfile.name') }}</span>
        <input
          v-model="name"
          type="text"
          maxlength="60"
          autocomplete="name"
          :placeholder="t('userProfile.namePlaceholder')"
        />
      </label>

      <label class="match-sync-field">
        <span
          >{{ t('userProfile.descriptionLabel') }} <small>{{ t('userProfile.optional') }}</small></span
        >
        <input v-model="description" type="text" maxlength="120" :placeholder="descriptionPlaceholder" />
      </label>

      <fieldset class="profile-language-options m-0 flex flex-wrap gap-2 border-0 p-0">
        <legend class="mb-1.5 text-xs font-semibold text-ink">{{ t('userProfile.language') }}</legend>
        <label v-for="language in appLocales" :key="language" class="profile-language-option ui-selection-label">
          <input
            v-model="selectedLocale"
            class="sr-only"
            type="radio"
            name="profile-language"
            :value="language"
            @change="emit('localeChange', language)"
          />
          <span class="profile-language-flag text-base" aria-hidden="true">{{ localeFlags[language] }}</span>
          <span>{{ localeLabels[language] }}</span>
        </label>
      </fieldset>

      <label
        v-if="profile"
        class="profile-screen-setting flex items-start gap-2 text-xs text-ink [&_input]:mt-px [&_input]:accent-orange"
      >
        <input v-model="keepScreenAwake" type="checkbox" />
        <span class="grid gap-0.5 [&_small]:text-xs [&_small]:leading-[1.4] [&_small]:text-muted">
          <strong>{{ t('userProfile.keepScreenAwake') }}</strong>
          <small>{{ t('userProfile.keepScreenAwakeHint') }}</small>
        </span>
      </label>

      <fieldset class="profile-language-options m-0 flex flex-wrap gap-2 border-0 p-0">
        <legend class="mb-1.5 text-xs font-semibold text-ink">{{ t('userProfile.expertMode') }}</legend>
        <label v-for="option in [false, true]" :key="String(option)" class="profile-language-option ui-selection-label">
          <input
            v-model="expertMode"
            class="sr-only"
            type="radio"
            name="profile-expert-mode"
            :value="option"
            @change="expertModeTouched = true"
          />
          <span>{{ t(option ? 'userProfile.expertModeChoice' : 'userProfile.normalMode') }}</span>
        </label>
        <small class="basis-full text-xs leading-[1.4] text-muted">{{ t('userProfile.expertModeHint') }}</small>
      </fieldset>

      <div
        v-if="profile"
        class="profile-connection-status flex items-center gap-2 rounded-lg border border-line bg-page px-3 py-2.5"
        role="status"
        aria-live="polite"
      >
        <span
          class="size-2 shrink-0 rounded-full bg-[#aaa89f]"
          :class="connection === 'online' ? '!bg-[#3a9d4a]' : connection === 'offline' ? '!bg-[#c65a51]' : ''"
          aria-hidden="true"
        ></span>
        <span class="text-xs text-ink">{{ connectionLabel }}</span>
      </div>

      <p class="profile-install-note m-0 text-xs leading-[1.4] text-muted">{{ t('userProfile.installStorageNote') }}</p>

      <p v-if="error" class="match-sync-error" role="alert">{{ error }}</p>
      <button
        v-if="profile"
        class="user-profile-reset self-start border-0 bg-transparent px-0 py-1.5 text-xs text-muted underline underline-offset-2"
        type="button"
        @click="emit('reset')"
      >
        {{ t('userProfile.reset') }}
      </button>
      <p v-if="profile" class="profile-build-id m-0 break-anywhere text-xs text-muted">
        {{ t('userProfile.buildVersion') }}: {{ buildId }}
      </p>
    </form>
    <template #footer>
      <AppButton v-if="profile" @click="emit('cancel')">{{ t('userProfile.cancel') }}</AppButton>
      <AppButton variant="primary" type="submit" form="user-profile-form" :disabled="!canSave">
        {{ t(profile ? 'userProfile.save' : 'userProfile.continue') }}
      </AppButton>
    </template>
  </ResponsiveSheet>
</template>
