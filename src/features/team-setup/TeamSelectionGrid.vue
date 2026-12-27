<script setup lang="ts">
import { teamGroupLabelKeys, type TeamGroup } from '../../domain/schedule'
import { useLocale } from '../../i18n/useLocale'
import TeamLogo from './TeamLogo.vue'

export type TeamSelectionSection = {
  group: TeamGroup
  teams: { key: string; label: string }[]
}

withDefaults(
  defineProps<{
    sections: TeamSelectionSection[]
    selected: string[]
    variant?: 'favorite' | 'catalog'
    disabled?: boolean
  }>(),
  {
    variant: 'catalog',
    disabled: false,
  },
)

const emit = defineEmits<{ select: [key: string] }>()
const { t } = useLocale()
</script>

<template>
  <div v-for="section in sections" :key="section.group" class="favorite-team-section mb-3 grid gap-1.5">
    <h3 :id="`${variant}-team-group-${section.group}`" class="m-0 text-[0.95em] opacity-75">
      {{ t(teamGroupLabelKeys[section.group]) }}
    </h3>
    <div
      class="grid gap-2 p-0.5"
      :class="
        variant === 'favorite'
          ? 'favorite-team-grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))]'
          : 'team-setup-team-grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))]'
      "
      role="group"
      :aria-labelledby="`${variant}-team-group-${section.group}`"
    >
      <button
        v-for="team in section.teams"
        :key="team.key"
        type="button"
        :disabled="disabled"
        :aria-label="team.label"
        :aria-pressed="selected.includes(team.key)"
        :class="[
          variant === 'favorite' ? 'favorite-team-tile ui-team-selection-favorite' : 'ui-team-selection-catalog',
          { 'is-favorite': variant === 'favorite' && selected.includes(team.key) },
        ]"
        :data-selected="selected.includes(team.key)"
        @click="emit('select', team.key)"
      >
        <template v-if="variant === 'catalog'">
          <TeamLogo :name="team.label" />
          <span>{{ team.label }}</span>
        </template>
        <template v-else>
          <span>{{ team.label }}</span>
          <span class="favorite-tile-heart text-[1.1em] leading-none text-line" aria-hidden="true">♥</span>
        </template>
      </button>
    </div>
  </div>
</template>
