<script setup lang="ts">
import { ref } from 'vue'
import { useLocale } from '../../i18n/useLocale'
import ScheduleSide from './ScheduleSide.vue'
import AppButton from '../../ui/AppButton.vue'

const emit = defineEmits<{ confirm: [side: 'home' | 'away']; cancel: [] }>()
const { t } = useLocale()
const props = defineProps<{
  homeName: string
  awayName: string
  homeClub?: string | null
  awayClub?: string | null
  homeLogoUrl?: string | null
  awayLogoUrl?: string | null
  fixedSide?: 'home' | 'away' | null
}>()
const side = ref<'home' | 'away' | null>(props.fixedSide ?? null)
</script>

<template>
  <div class="join-side-picker mt-2 grid gap-2.5">
    <p class="statistics-hint">{{ t('sessions.pickSide') }}</p>
    <div class="join-side-options grid grid-cols-2 gap-3">
      <button
        v-for="option in ['home', 'away'] as const"
        :key="option"
        type="button"
        class="join-side-option ui-team-option"
        :class="{ 'is-selected': side === option, 'is-other': side !== null && side !== option }"
        :data-state="side === option ? 'selected' : side !== null ? 'other' : 'default'"
        :aria-pressed="side === option"
        :disabled="!!fixedSide && option !== fixedSide"
        @click="side = option"
      >
        <ScheduleSide
          :team="option === 'home' ? homeName : awayName"
          :club="option === 'home' ? homeClub : awayClub"
          :logo-url="option === 'home' ? homeLogoUrl : awayLogoUrl"
        />
      </button>
    </div>
    <div class="session-actions flex flex-wrap gap-2">
      <AppButton variant="primary" :disabled="!side" @click="side && emit('confirm', side)">{{
        t('sessions.continue')
      }}</AppButton>
      <AppButton @click="emit('cancel')">{{ t('sessions.cancelPick') }}</AppButton>
    </div>
  </div>
</template>
