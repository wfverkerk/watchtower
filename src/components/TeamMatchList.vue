<script setup lang="ts">
import type { ZoebasMatch } from '../services/zoebasMatches'
import TeamLogo from './TeamLogo.vue'

defineProps<{
  title: string
  matches: ZoebasMatch[]
  selectedId: string | null
  recommendedId?: string | null
  recommendedLabel: string
  cancelledLabel: string
  formatDate: (match: ZoebasMatch) => string
  formatVenue: (venue: string) => string
}>()

const emit = defineEmits<{ select: [match: ZoebasMatch] }>()
</script>

<template>
  <h4>{{ title }}</h4>
  <slot name="empty" />
  <button
    v-for="match in matches"
    :key="match.id"
    class="team-setup-match-option grid gap-[3px] rounded-[7px] border border-line bg-panel p-[9px_10px] text-left text-[10px] text-ink disabled:cursor-not-allowed disabled:opacity-55 [&.selected]:border-orange [&.selected]:bg-[color-mix(in_srgb,var(--orange)_8%,var(--panel))] [&>span]:text-muted [&_strong]:text-[11px]"
    :class="{ selected: selectedId === match.id }"
    type="button"
    :disabled="match.status === 'Cancelled'"
    :aria-pressed="selectedId === match.id"
    @click="emit('select', match)"
  >
    <span class="team-setup-match-date">{{ formatDate(match) }}</span>
    <strong class="team-setup-match-teams flex flex-wrap items-center gap-1 [&_.team-logo]:size-5">
      <TeamLogo :name="match.homeTeamName" />
      {{ match.homeTeamName }}
      <template v-if="match.homeScore !== null || match.awayScore !== null">
        {{ match.homeScore ?? '–' }} – {{ match.awayScore ?? '–' }}
      </template>
      <template v-else>–</template>
      <TeamLogo :name="match.awayTeamName" />
      {{ match.awayTeamName }}
    </strong>
    <span v-if="match.venue">{{ formatVenue(match.venue) }}</span>
    <span v-if="match.id === recommendedId" class="team-setup-match-badge font-bold text-orange!">{{ recommendedLabel }}</span>
    <span v-if="match.status === 'Cancelled'" class="team-setup-match-badge font-bold text-orange!">{{ cancelledLabel }}</span>
  </button>
</template>
