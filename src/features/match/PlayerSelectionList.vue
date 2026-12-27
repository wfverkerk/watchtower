<script setup lang="ts">
import type { Player } from '../../domain/game'
import PlayerButton from './PlayerButton.vue'

const props = withDefaults(
  defineProps<{
    players: Player[]
    playerFouls: Record<string, number>
    selectedIds?: string[]
    noAssistPlayerId?: string
    disabled?: boolean
    maxSelections?: number
    showPressed?: boolean
  }>(),
  {
    selectedIds: () => [],
    noAssistPlayerId: undefined,
    disabled: false,
    maxSelections: undefined,
    showPressed: true,
  },
)

const emit = defineEmits<{ select: [playerId: string] }>()

function selectionId(player: Player) {
  return isNoAssist(player) ? 'none' : player.id
}

function isNoAssist(player: Player) {
  return props.noAssistPlayerId !== undefined && player.id === props.noAssistPlayerId
}

function selected(player: Player) {
  return props.selectedIds.includes(selectionId(player))
}
</script>

<template>
  <div>
    <PlayerButton
      v-for="player in players"
      :key="player.id"
      :player="player"
      :foul-count="playerFouls[player.id] ?? 0"
      :no-assist="isNoAssist(player)"
      :selected="selected(player)"
      :class="{ 'no-assist-button': isNoAssist(player) }"
      :show-pressed="showPressed"
      :disabled="disabled || (maxSelections !== undefined && !selected(player) && selectedIds.length >= maxSelections)"
      @click="emit('select', selectionId(player))"
    />
  </div>
</template>
