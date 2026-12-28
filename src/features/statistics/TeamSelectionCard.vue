<script setup lang="ts">
import type { StatisticsTeam } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import AppCard from '../../ui/AppCard.vue'

defineProps<{
  busy: boolean
  teams: StatisticsTeam[]
  teamId: string
}>()

const emit = defineEmits<{
  'update:teamId': [value: string]
}>()
const { t } = useLocale()
</script>

<template>
  <AppCard :title="t('statistics.teamSelection')">
    <p class="statistics-hint mb-3">{{ t('statistics.publicStatisticsHint') }}</p>
    <label v-if="teams.length" class="match-sync-field"
      >{{ t('statistics.team') }}
      <select
        :value="teamId"
        :disabled="busy"
        @change="emit('update:teamId', ($event.target as HTMLSelectElement).value)"
      >
        <option value="">{{ t('statistics.selectTeam') }}</option>
        <option v-for="team in teams" :key="team.id" :value="team.id">{{ team.name }}</option>
      </select>
    </label>
    <p v-else class="statistics-hint">{{ t('statistics.noTeams') }}</p>
  </AppCard>
</template>
