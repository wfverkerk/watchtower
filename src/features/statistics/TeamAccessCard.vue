<script setup lang="ts">
import type { StatisticsTeam } from '../../services/statistics'
import { useLocale } from '../../i18n/useLocale'
import AppButton from '../../ui/AppButton.vue'
import AppCard from '../../ui/AppCard.vue'
import FormField from '../../ui/FormField.vue'

defineProps<{
  code: string
  busy: boolean
  teams: StatisticsTeam[]
  teamId: string
  hasSelectedTeam: boolean
  includePractice: boolean
  practiceCount: number
}>()

const emit = defineEmits<{
  join: []
  'update:code': [value: string]
  'update:teamId': [value: string]
  'update:includePractice': [value: boolean]
}>()
const { t } = useLocale()
</script>

<template>
  <AppCard :title="t('statistics.teamAccess')">
    <form class="flex flex-wrap items-end gap-2.5" @submit.prevent="emit('join')">
      <FormField
        >{{ t('statistics.teamCode') }}
        <input
          :value="code"
          maxlength="24"
          autocomplete="off"
          autocapitalize="characters"
          @input="emit('update:code', ($event.target as HTMLInputElement).value)"
        />
      </FormField>
      <AppButton variant="primary" type="submit" :disabled="busy || !code.trim()">{{
        t('statistics.joinTeam')
      }}</AppButton>
    </form>
    <p class="statistics-hint">{{ t('statistics.teamCodeHint') }}</p>
    <label v-if="teams.length" class="match-sync-field mt-4"
      >{{ t('statistics.team') }}
      <select
        :value="teamId"
        :disabled="busy"
        @change="emit('update:teamId', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="team in teams" :key="team.id" :value="team.id">{{ team.name }}</option>
      </select>
    </label>
    <label v-if="hasSelectedTeam" class="statistics-practice-filter mt-3 flex items-center gap-2 text-sm">
      <input
        :checked="includePractice"
        type="checkbox"
        @change="emit('update:includePractice', ($event.target as HTMLInputElement).checked)"
      />
      {{ t('statistics.includePractice', { count: practiceCount }) }}
    </label>
  </AppCard>
</template>
