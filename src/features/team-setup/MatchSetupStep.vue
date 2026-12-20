<script setup lang="ts">
import { useLocale } from '../../i18n/useLocale'
import type { OpponentTeam } from '../../services/opponentTeams'
import type { ZoebasMatch } from '../../services/zoebasMatches'
import OpponentTeamInput from './OpponentTeamInput.vue'
import TeamMatchList from './TeamMatchList.vue'

defineProps<{
  opponentName: string
  manualStart: string
  opponentTeams: OpponentTeam[]
  loading: boolean
  error: string
  matches: ZoebasMatch[]
  upcomingMatches: ZoebasMatch[]
  pastMatches: ZoebasMatch[]
  selectedId: string | null
  recommendedId?: string | null
  hasSelection: boolean
  formatDate: (match: ZoebasMatch) => string
}>()

const emit = defineEmits<{
  'update:opponentName': [value: string]
  'update:manualStart': [value: string]
  select: [match: ZoebasMatch]
}>()
const { t } = useLocale()
</script>

<template>
  <section class="team-setup-matches" aria-labelledby="team-match-heading">
    <h3 id="team-match-heading">{{ t('teamSetup.chooseMatch') }}</h3>
    <OpponentTeamInput
      :model-value="opponentName"
      :teams="opponentTeams"
      :label="t('teamSetup.manualOpponent')"
      :placeholder="t('teamSetup.manualOpponent')"
      @update:model-value="emit('update:opponentName', $event)"
    />
    <label v-if="opponentName.trim()" class="team-setup-field">
      <span>{{ t('teamSetup.startTime') }}</span>
      <input
        :value="manualStart"
        type="datetime-local"
        required
        @input="emit('update:manualStart', ($event.target as HTMLInputElement).value)"
      />
    </label>
    <p v-if="loading" class="team-setup-hint" role="status">{{ t('teamSetup.loadingMatches') }}</p>
    <p v-if="error" class="team-setup-error" role="alert">{{ error }}</p>
    <template v-else-if="!loading && matches.length">
      <TeamMatchList
        :title="t('teamSetup.program')"
        :matches="upcomingMatches"
        :selected-id="selectedId"
        :recommended-id="recommendedId"
        :recommended-label="t('teamSetup.recommendedMatch')"
        :cancelled-label="t('teamSetup.cancelledMatch')"
        :format-date="formatDate"
        :format-venue="(venue) => t('teamSetup.venue', { venue })"
        @select="emit('select', $event)"
      >
        <template #empty
          ><p v-if="!upcomingMatches.length" class="team-setup-hint">
            {{ t('teamSetup.noUpcomingMatches') }}
          </p></template
        >
      </TeamMatchList>
      <TeamMatchList
        :title="t('teamSetup.results')"
        :matches="pastMatches"
        :selected-id="selectedId"
        :recommended-id="recommendedId"
        :recommended-label="t('teamSetup.recommendedMatch')"
        :cancelled-label="t('teamSetup.cancelledMatch')"
        :format-date="formatDate"
        :format-venue="(venue) => t('teamSetup.venue', { venue })"
        @select="emit('select', $event)"
      >
        <template #empty
          ><p v-if="!pastMatches.length" class="team-setup-hint">{{ t('teamSetup.noPastMatches') }}</p></template
        >
      </TeamMatchList>
    </template>
    <p v-else-if="!loading && !error" class="team-setup-hint">{{ t('teamSetup.noMatches') }}</p>
    <p v-if="!hasSelection" class="team-setup-error">{{ t('teamSetup.chooseMatchRequired') }}</p>
  </section>
</template>
