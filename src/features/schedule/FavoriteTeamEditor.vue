<script setup lang="ts">
import TeamSelection from '../team-setup/TeamSelectionGrid.vue'
import AppButton from '../../ui/AppButton.vue'
import AppCard from '../../ui/AppCard.vue'
import type { TeamGroup } from '../../domain/schedule'

defineProps<{
  title: string
  sections: { group: TeamGroup; teams: { key: string; label: string }[] }[]
  selected: string[]
  allSelected: boolean
  selectAllLabel: string
  deselectAllLabel: string
  saveLabel: string
}>()

const emit = defineEmits<{
  select: [key: string]
  selectAll: []
  deselectAll: []
  save: []
}>()
</script>

<template>
  <AppCard class="my-teams-editor" :title="title">
    <div class="session-actions flex flex-wrap gap-2">
      <AppButton :disabled="allSelected" @click="emit('selectAll')">{{ selectAllLabel }}</AppButton>
      <AppButton :disabled="!selected.length" @click="emit('deselectAll')">{{ deselectAllLabel }}</AppButton>
    </div>
    <TeamSelection
      variant="favorite"
      :sections="sections"
      :selected="selected"
      @select="emit('select', $event)"
    />
    <div class="session-actions flex flex-wrap gap-2">
      <AppButton variant="primary" :disabled="!selected.length" @click="emit('save')">{{ saveLabel }}</AppButton>
    </div>
  </AppCard>
</template>
