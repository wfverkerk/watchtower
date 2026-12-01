<script setup lang="ts">
import type { StatisticsPlayer } from '../services/statistics'
import { useLocale } from '../i18n/useLocale'
import AppButton from './ui/AppButton.vue'

defineProps<{
  busy: boolean
  roster: StatisticsPlayer[]
  playerName: string
  playerNumber: string
  playerPrivate: boolean
  editingPlayerId: string | null
  displayPlayer: (player: StatisticsPlayer) => string
}>()

const emit = defineEmits<{
  save: []
  cancel: []
  edit: [player: StatisticsPlayer]
  'update:playerName': [value: string]
  'update:playerNumber': [value: string]
  'update:playerPrivate': [value: boolean]
}>()
const { t } = useLocale()
</script>

<template>
  <details class="panel statistics-card statistics-roster-editor open:[&_summary]:mb-3">
    <summary class="cursor-pointer font-display text-xl font-bold">{{ t('statistics.manageRoster') }}</summary>
    <p class="statistics-hint">{{ t('statistics.privateHint') }}</p>
    <form class="statistics-player-form flex flex-wrap items-end gap-2.5" @submit.prevent="emit('save')">
      <label class="match-sync-field min-w-[90px]">{{ t('statistics.playerName') }}<input :value="playerName" maxlength="100" required @input="emit('update:playerName', ($event.target as HTMLInputElement).value)"></label>
      <label class="match-sync-field min-w-[90px]">{{ t('statistics.jersey') }}<input :value="playerNumber" inputmode="numeric" pattern="[0-9]{1,2}" required @input="emit('update:playerNumber', ($event.target as HTMLInputElement).value)"></label>
      <label><input :checked="playerPrivate" type="checkbox" @change="emit('update:playerPrivate', ($event.target as HTMLInputElement).checked)"> {{ t('statistics.private') }}</label>
      <AppButton variant="primary" type="submit" :disabled="busy">{{ t(editingPlayerId ? 'statistics.savePlayer' : 'statistics.addPlayer') }}</AppButton>
      <AppButton v-if="editingPlayerId" @click="emit('cancel')">{{ t('statistics.cancel') }}</AppButton>
    </form>
    <ul class="statistics-roster list-none p-0">
      <li v-for="player in roster" :key="player.id" class="flex items-center justify-between gap-2.5">
        <span>#{{ player.jerseyNumber }} · {{ displayPlayer(player) }} <small v-if="player.isPrivate">{{ t('statistics.private') }}</small></span>
        <button type="button" class="text-button" @click="emit('edit', player)">{{ t('statistics.edit') }}</button>
      </li>
    </ul>
  </details>
</template>
