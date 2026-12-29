<script setup lang="ts">
import { ref } from 'vue'
import { useLocale } from '../../i18n/useLocale'
import BaseDialog from '../../ui/BaseDialog.vue'
import JoinSidePicker from './JoinSidePicker.vue'
import ScheduleSide from './ScheduleSide.vue'
import AppButton from '../../ui/AppButton.vue'

defineProps<{
  homeName: string
  awayName: string
  homeClub?: string | null
  awayClub?: string | null
  homeLogoUrl?: string | null
  awayLogoUrl?: string | null
  trackedSide?: 'home' | 'away' | null
  locationRequired?: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  view: []
  scorer: [side: 'home' | 'away']
  cancel: []
}>()

const { t } = useLocale()
const step = ref<'choose' | 'scorer'>('choose')
</script>

<template>
  <BaseDialog dialog-class="user-profile-dialog" size="lg" labelledby="role-dialog-title" @close="emit('cancel')">
    <div class="role-dialog grid gap-3">
      <h2 id="role-dialog-title" class="m-0 text-lg">{{ t('roles.title') }}</h2>
      <div
        class="role-teams grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-xl bg-page p-3"
      >
        <ScheduleSide :team="homeName" :club="homeClub" :logo-url="homeLogoUrl" />
        <span class="text-muted" aria-hidden="true">–</span>
        <ScheduleSide :team="awayName" :club="awayClub" :logo-url="awayLogoUrl" />
      </div>

      <template v-if="step === 'choose'">
        <p class="role-notice m-0 rounded-lg bg-[#f26a3620] px-2.5 py-2 text-sm font-semibold text-ink" role="status">
          {{ t('roles.noScorer') }}
        </p>
        <p v-if="locationRequired !== false" class="statistics-hint m-0">{{ t('roles.location.requirement') }}</p>
        <div class="role-options grid gap-2.5">
          <button
            type="button"
            class="role-option grid gap-1 rounded-xl border border-line bg-panel p-3.5 text-left text-ink transition-colors not-disabled:hover:border-[#bdb9b0] not-disabled:hover:bg-hover not-disabled:active:border-orange disabled:cursor-not-allowed disabled:opacity-55 motion-reduce:transition-none"
            :disabled="busy"
            @click="step = 'scorer'"
          >
            <strong class="text-base">{{ t('roles.scorerTitle') }}</strong>
            <span class="text-sm leading-[1.35] text-muted">{{ t('roles.scorerText') }}</span>
          </button>
          <button
            type="button"
            class="role-option grid gap-1 rounded-xl border border-line bg-panel p-3.5 text-left text-ink transition-colors not-disabled:hover:border-[#bdb9b0] not-disabled:hover:bg-hover not-disabled:active:border-orange disabled:cursor-not-allowed disabled:opacity-55 motion-reduce:transition-none"
            :disabled="busy"
            @click="emit('view')"
          >
            <strong class="text-base">{{ t('roles.viewerTitle') }}</strong>
            <span class="text-sm leading-[1.35] text-muted">{{ t('roles.viewerText') }}</span>
          </button>
        </div>
        <AppButton @click="emit('cancel')">{{ t('sessions.cancelPick') }}</AppButton>
      </template>

      <template v-else>
        <div
          class="role-disclaimer grid gap-1 rounded-xl border border-orange bg-[color-mix(in_srgb,var(--orange)_10%,var(--panel))] p-3"
        >
          <strong>{{ t('roles.disclaimerTitle') }}</strong>
          <p class="m-0 text-sm leading-[1.4]">{{ t('roles.disclaimer') }}</p>
        </div>
        <JoinSidePicker
          :home-name="homeName"
          :away-name="awayName"
          :home-club="homeClub"
          :away-club="awayClub"
          :home-logo-url="homeLogoUrl"
          :away-logo-url="awayLogoUrl"
          :fixed-side="trackedSide"
          @confirm="emit('scorer', $event)"
          @cancel="step = 'choose'"
        />
      </template>
    </div>
  </BaseDialog>
</template>
