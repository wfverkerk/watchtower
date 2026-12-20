<script setup lang="ts">
import TeamSelection from '../team-setup/TeamSelectionGrid.vue'
import AppButton from '../../ui/AppButton.vue'
import ResponsiveSheet from '../../ui/ResponsiveSheet.vue'
import type { TeamGroup } from '../../domain/schedule'

defineProps<{
  title: string
  sections: { group: TeamGroup; teams: { key: string; label: string }[] }[]
  selected: string[]
  allSelected: boolean
  selectAllLabel: string
  deselectAllLabel: string
  saveLabel: string
  cancelLabel: string
}>()

const emit = defineEmits<{
  select: [key: string]
  selectAll: []
  deselectAll: []
  save: []
  cancel: []
}>()
</script>

<template>
  <ResponsiveSheet
    class="my-teams-editor"
    :title="title"
    :close-label="cancelLabel"
    @close="emit('cancel')"
  >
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
    <template #footer>
      <AppButton variant="primary" :disabled="!selected.length" @click="emit('save')">{{ saveLabel }}</AppButton>
    </template>
  </ResponsiveSheet>
</template>
