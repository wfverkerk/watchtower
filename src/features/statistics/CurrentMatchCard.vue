<script setup lang="ts">
import type { MatchScorers } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import AppButton from '../../ui/AppButton.vue'
import AppCard from '../../ui/AppCard.vue'

defineProps<{
  scorers: MatchScorers
  busy: boolean
  liveScorerId: string
  scorerId: string
  teamId: string
  currentTeamId?: string
  syncStatus: string
}>()

const emit = defineEmits<{
  changeLive: []
  changeScorer: []
  finish: []
  'update:liveScorerId': [value: string]
  'update:scorerId': [value: string]
}>()
const { t } = useLocale()
</script>

<template>
  <AppCard :title="t('statistics.currentMatch')">
    <p class="statistics-hint">{{ t('statistics.scorerHint') }}</p>
    <p v-if="scorers.scorerId" class="statistics-hint">{{ t('roles.scorerIs', { name: scorers.scorerName ?? '' }) }}</p>
    <template v-if="scorers.canManageLive && !scorers.scorerId">
      <label class="match-sync-field"
        >{{ t('sessions.liveScorer') }}
        <select :value="liveScorerId" @change="emit('update:liveScorerId', ($event.target as HTMLSelectElement).value)">
          <option v-for="scorer in scorers.scorers" :key="scorer.id" :value="scorer.id" :disabled="!scorer.updatedAt">
            {{ scorer.name }} ·
            {{ scorer.updatedAt ? new Date(scorer.updatedAt).toLocaleString() : t('statistics.noSnapshot') }}
          </option>
        </select>
      </label>
      <AppButton
        :disabled="busy || !liveScorerId || liveScorerId === scorers.liveTrackerId"
        @click="emit('changeLive')"
        >{{ t('sessions.setLiveScorer') }}</AppButton
      >
    </template>
    <label v-if="!scorers.scorerId" class="match-sync-field"
      >{{ t('statistics.officialScorer') }}
      <select :value="scorerId" @change="emit('update:scorerId', ($event.target as HTMLSelectElement).value)">
        <option v-for="scorer in scorers.scorers" :key="scorer.id" :value="scorer.id" :disabled="!scorer.updatedAt">
          {{ scorer.name }} ·
          {{ scorer.updatedAt ? new Date(scorer.updatedAt).toLocaleString() : t('statistics.noSnapshot') }}
        </option>
      </select>
    </label>
    <p v-if="scorers.finishedAt" class="statistics-hint">
      {{ t('statistics.finishedAt', { date: new Date(scorers.finishedAt).toLocaleString() }) }}
    </p>
    <AppButton
      v-if="scorers.finishedAt && !scorers.scorerId"
      variant="primary"
      :disabled="busy || !scorerId"
      @click="emit('changeScorer')"
      >{{ t('statistics.changeScorer') }}</AppButton
    >
    <AppButton
      v-else-if="!scorers.finishedAt"
      variant="primary"
      :disabled="
        busy ||
        !teamId ||
        (!!currentTeamId && teamId !== currentTeamId) ||
        !scorers.scorers.some((scorer) => scorer.id === scorerId && scorer.updatedAt) ||
        syncStatus !== 'synced'
      "
      @click="emit('finish')"
      >{{ t('statistics.finishMatch') }}</AppButton
    >
    <p v-if="!scorers.finishedAt && currentTeamId && teamId && teamId !== currentTeamId" class="statistics-hint">
      {{ t('statistics.wrongTeam') }}
    </p>
    <p v-if="!scorers.finishedAt && syncStatus !== 'synced'" class="statistics-hint">
      {{ t('statistics.syncBeforeFinish') }}
    </p>
  </AppCard>
</template>
