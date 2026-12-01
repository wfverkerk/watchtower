<script setup lang="ts">
import { useLocale } from '../i18n/useLocale'
import type { Player } from '../domain/game'
import PlayerSelectionList from './PlayerSelectionList.vue'
import BaseDialog from './BaseDialog.vue'
import DialogHeader from './DialogHeader.vue'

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
  <BaseDialog
    variant="player"
    dialog-class="lineup-picker"
    labelledby="lineup-picker-title"
    :label="t('lineup.dialog', { team: teamName })"
    close-on-backdrop
    @close="emit('cancel')"
  >
      <DialogHeader :eyebrow="`${teamName} · ${t('lineup.heading')}`" :title="periodLabel === undefined ? t('lineup.chooseFive') : t('lineup.chooseForPeriod', { period: periodLabel })" title-id="lineup-picker-title" />
      <p class="lineup-count">{{ t('lineup.selectedCount', { count: selectedPlayerIds.length }) }}</p>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <PlayerSelectionList
        class="lineup-player-grid grid max-h-[50vh] grid-cols-3 gap-1.5 overflow-y-auto [&_.picker-player]:min-h-[72px] [&_.picker-player]:border-[#e5e2dc] [&_.picker-player]:bg-[#faf9f7] [&_.picker-player.selected]:border-[#478c59] [&_.picker-player.selected]:bg-[#478c59] [&_.picker-player.selected]:text-white [&_.picker-player.selected_.jersey-number]:bg-white [&_.picker-player.selected_.jersey-number]:text-[#397f4c] dark:[&_.picker-player]:border-line dark:[&_.picker-player]:bg-control"
        :players="players"
        :player-fouls="playerFouls"
        :selected-ids="selectedPlayerIds"
        :max-selections="5"
        @select="emit('toggle', $event)"
      />
      <div class="scoring-picker-footer mt-3 grid grid-cols-[1fr_1.4fr] gap-2">
        <button class="picker-cancel min-h-11 w-full rounded-[7px] border border-line bg-[#faf9f7] text-xs font-semibold text-[#66645e]" @click="emit('cancel')">{{ t('lineup.cancel') }}</button>
        <button class="picker-confirm min-h-11 rounded-[7px] border-0 bg-orange text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-[#e8e6e1] disabled:text-[#aaa79f]" :disabled="selectedPlayerIds.length < 2 || selectedPlayerIds.length > 5" @click="emit('save')">
          {{ t(periodLabel === undefined ? 'lineup.confirm' : 'lineup.startPeriod') }}
        </button>
      </div>
  </BaseDialog>
</template>
