<script setup lang="ts">
import { useLocale } from '../../i18n/useLocale'
import type { OpponentTeam } from '../../services/opponentTeams'
import OpponentTeamInput from './OpponentTeamInput.vue'
import OpponentRosterEditor from './OpponentRosterEditor.vue'

defineProps<{
  opponentName: string
  teamName: string
  opponentTeams: OpponentTeam[]
  players: { id: string; name: string; jerseyNumber: string }[]
  countLabel: string
  error: string
}>()

const emit = defineEmits<{
  'update:opponentName': [value: string]
  'update:teamName': [value: string]
  addPlayer: []
  removePlayer: [id: string]
}>()
const { t } = useLocale()
</script>

<template>
  <section class="team-setup-matches" aria-labelledby="practice-opponent-heading">
    <h3 id="practice-opponent-heading">{{ t('teamSetup.practiceOpponent') }}</h3>
    <p class="team-setup-hint">{{ t('teamSetup.practiceOpponentHint') }}</p>
    <OpponentTeamInput
      :model-value="opponentName"
      :teams="opponentTeams"
      :label="t('teamSetup.opponentClub')"
      :placeholder="t('teamSetup.opponentClub')"
      @update:model-value="emit('update:opponentName', $event)"
    />
    <label class="team-setup-field">
      <span>{{ t('teamSetup.opponentTeam') }}</span>
      <input
        :value="teamName"
        type="text"
        maxlength="40"
        :placeholder="t('teamSetup.opponentTeamPlaceholder')"
        @input="emit('update:teamName', ($event.target as HTMLInputElement).value)"
      />
    </label>
    <OpponentRosterEditor
      :players="players"
      :title="t('teamSetup.opponentPlayers')"
      :count-label="countLabel"
      :number-label="t('teamSetup.jerseyNumber')"
      :name-label="t('teamSetup.playerName')"
      present-label=""
      :add-label="`+ ${t('teamSetup.addPlayer')}`"
      :remove-label="t('teamSetup.removePlayer')"
      :error="error"
      @add="emit('addPlayer')"
      @remove="emit('removePlayer', $event)"
    />
  </section>
</template>
