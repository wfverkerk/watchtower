<script setup lang="ts">
import { useLocale } from '../../i18n/useLocale'
import type { TeamGroup } from '../../domain/schedule'
import TeamSelectionGrid from './TeamSelectionGrid.vue'
import AppButton from '../../ui/AppButton.vue'

defineProps<{
  sections: { group: TeamGroup; teams: { key: string; label: string }[] }[]
  selectedId: string
  loading: boolean
  cached: boolean
  empty: boolean
  practice: boolean
  disabled: boolean
  localOnly: boolean
  localName: string
}>()

const emit = defineEmits<{
  select: [id: string]
  'update:localName': [value: string]
  addLocal: []
}>()
const { t } = useLocale()
</script>

<template>
  <h3>{{ t('teamSetup.chooseClubTeam') }}</h3>
  <p v-if="practice" class="team-setup-hint">{{ t('teamSetup.practiceHint') }}</p>
  <p v-if="loading" class="team-setup-hint" role="status">{{ t('teamSetup.loadingClubTeams') }}</p>
  <p v-if="cached" class="team-setup-hint" role="status">{{ t('teamSetup.cachedTeams') }}</p>
  <p v-else-if="empty" class="team-setup-hint" role="status">{{ t('teamSetup.noTeamsWithPlayers') }}</p>
  <TeamSelectionGrid
    :sections="sections"
    :selected="selectedId ? [selectedId] : []"
    :disabled="disabled"
    @select="emit('select', $event)"
  />
  <div v-if="localOnly" class="team-setup-field">
    <label for="local-team-name">{{ t('sessions.localTeam') }}</label>
    <input
      id="local-team-name"
      :value="localName"
      type="text"
      maxlength="60"
      @input="emit('update:localName', ($event.target as HTMLInputElement).value)"
    />
    <AppButton :disabled="!localName.trim()" @click="emit('addLocal')">{{ t('sessions.addLocalTeam') }}</AppButton>
  </div>
</template>
