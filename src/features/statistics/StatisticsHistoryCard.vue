<script setup lang="ts">
import { matchPlayerId } from '../../domain/statistics'
import type { StatisticsMatch, StatisticsPlayer } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import AppCard from '../../ui/AppCard.vue'

defineProps<{
  matches: StatisticsMatch[]
  roster: StatisticsPlayer[]
  busy: boolean
  matchLabel: (match: StatisticsMatch) => string
  displayPlayer: (player: StatisticsPlayer) => string
}>()

const emit = defineEmits<{ link: [match: StatisticsMatch, playerId: string, event: Event] }>()
const { t } = useLocale()
</script>

<template>
  <AppCard :title="t('statistics.history')">
    <p class="statistics-hint">{{ t('statistics.mappingHint') }}</p>
    <p v-if="!matches.length" class="statistics-hint">{{ t('statistics.noHistory') }}</p>
    <article v-for="match in matches" :key="match.id" class="border-t border-line py-3.5">
      <strong>{{ matchLabel(match) }}</strong>
      <p class="statistics-hint">
        {{ t('statistics.snapshotTime', { date: new Date(match.snapshotUpdatedAt).toLocaleString() }) }}
      </p>
      <div
        v-for="player in match.game.players.filter((item) => item.teamId === match.game.teams[0].id)"
        :key="player.id"
        class="mt-2 flex items-center gap-3"
      >
        <span>#{{ player.jerseyNumber || '—' }}</span>
        <select
          class="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-panel p-2 text-ink"
          :value="matchPlayerId(match, player.id, roster) ?? ''"
          :disabled="!match.canEdit || busy"
          :aria-label="t('statistics.linkPlayer', { number: player.jerseyNumber })"
          @change="emit('link', match, player.id, $event)"
        >
          <option value="">{{ t('statistics.unlinked') }}</option>
          <option
            v-for="person in roster"
            :key="person.id"
            :value="person.id"
            :disabled="
              match.game.players.some(
                (other) => other.id !== player.id && matchPlayerId(match, other.id, roster) === person.id,
              )
            "
          >
            {{ displayPlayer(person) }} · #{{ person.jerseyNumber }}
          </option>
        </select>
      </div>
      <p v-if="!match.canEdit" class="statistics-hint">{{ t('statistics.matchMemberToLink') }}</p>
    </article>
  </AppCard>
</template>
