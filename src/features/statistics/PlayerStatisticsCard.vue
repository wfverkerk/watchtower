<script setup lang="ts">
import type { PlayerBoxScore } from '../../domain/statistics'
import type { StatisticsPlayer } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import { computed, ref } from 'vue'
import BoxScoreTable from './BoxScoreTable.vue'
import { createTeamStatisticsPng } from '../../services/teamStatisticsImage'
import { reportError } from '../../services/logger'

type PlayerSummary = {
  player: StatisticsPlayer
  games: number
  totals: PlayerBoxScore
  plusMinus: number | null
}

const props = defineProps<{
  roster: StatisticsPlayer[]
  summaries: PlayerSummary[]
  teamName: string
  recentForm: {
    code: 'W' | 'D' | 'L'
    label: string
    result: 'win' | 'draw' | 'loss'
    match: {
      homeTeam: string
      awayTeam: string
      homeScore: number
      awayScore: number
      homeClub?: string | null
      awayClub?: string | null
    }
  }[]
}>()

const { t, locale } = useLocale()
const focusedPlayerId = ref('')
const exporting = ref(false)
const exportError = ref('')
const boxScoreRows = computed(() =>
  props.summaries.map((summary) => ({
    id: summary.player.id,
    name: summary.player.name || t('app.defaultPlayer', { number: summary.player.jerseyNumber || '—' }),
    jerseyNumber: summary.player.jerseyNumber,
    stats: summary.totals,
    plusMinus: summary.plusMinus,
  })),
)

function toggleFocusedPlayer(playerId: string) {
  focusedPlayerId.value = focusedPlayerId.value === playerId ? '' : playerId
}

function exportFileName() {
  const team = props.teamName
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
  return `${team || 'team'}-statistieken.png`
}

async function exportPng() {
  if (exporting.value) return
  exporting.value = true
  exportError.value = ''
  try {
    const blob = await createTeamStatisticsPng({
      title: props.teamName,
      subtitle: t('statistics.teamOverview'),
      playerLabel: t('statistics.player'),
      dateLabel: new Date().toLocaleDateString(locale.value),
      rows: boxScoreRows.value.map((row) => ({
        name: row.name,
        jerseyNumber: row.jerseyNumber,
        stats: row.stats,
        plusMinus: row.plusMinus,
      })),
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = exportFileName()
    link.hidden = true
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (reason) {
    reportError('Failed to export team statistics.', reason)
    exportError.value = t('statistics.exportFailed')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <section>
    <p v-if="!roster.length" class="statistics-hint">{{ t('statistics.emptyRoster') }}</p>
    <template v-else>
      <BoxScoreTable
        :title="t('statistics.teamOverview')"
        :rows="boxScoreRows"
        :selected-id="focusedPlayerId"
        :recent-form="recentForm"
        :action-label="exporting ? t('statistics.exportingPng') : t('statistics.exportPng')"
        :action-busy="exporting"
        :info-label="`${t('report.statisticsAccuracyHint')} ${t('statistics.practiceExcludedFromTotals')}`"
        @select="toggleFocusedPlayer"
        @export="exportPng"
      />
      <p v-if="exportError" class="statistics-hint" role="alert">{{ exportError }}</p>
    </template>
  </section>
</template>
