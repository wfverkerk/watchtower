<script setup lang="ts">
import { useLocale } from '../../i18n/useLocale'
import type { Player } from '../../domain/game'
import PlayerSelectionList from './PlayerSelectionList.vue'
import ResponsiveSheet from '../../ui/ResponsiveSheet.vue'
import AppButton from '../../ui/AppButton.vue'

const { t } = useLocale()

defineProps<{
  teamName: string
  players: Player[]
  selectedPlayerIds: string[]
  periodLabel?: string
  error: string
  playerFouls: Record<string, number>
}>()

const emit = defineEmits<{
  cancel: []
  save: []
  toggle: [playerId: string]
}>()
</script>

<template>
  <ResponsiveSheet
    class="lineup-picker"
    :eyebrow="`${teamName} · ${t('lineup.heading')}`"
    :title="periodLabel === undefined ? t('lineup.chooseFive') : t('lineup.chooseForPeriod', { period: periodLabel })"
    :close-label="t('lineup.cancel')"
    @close="emit('cancel')"
  >
      <p class="lineup-count">{{ t('lineup.selectedCount', { count: selectedPlayerIds.length }) }}</p>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <PlayerSelectionList
        class="lineup-player-grid ui-lineup-grid"
        :players="players"
        :player-fouls="playerFouls"
        :selected-ids="selectedPlayerIds"
        :max-selections="5"
        @select="emit('toggle', $event)"
      />
      <template #footer>
        <AppButton @click="emit('cancel')">{{ t('lineup.cancel') }}</AppButton>
        <AppButton variant="primary" :disabled="selectedPlayerIds.length < 2 || selectedPlayerIds.length > 5" @click="emit('save')">
          {{ t(periodLabel === undefined ? 'lineup.confirm' : 'lineup.startPeriod') }}
        </AppButton>
      </template>
  </ResponsiveSheet>
</template>
