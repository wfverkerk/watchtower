<script setup lang="ts">
import type { TeamProfilePlayer } from '../../services/teamProfiles'

defineProps<{
  player: Pick<TeamProfilePlayer, 'name' | 'jerseyNumber'> & Partial<Pick<TeamProfilePlayer, 'statisticsPrivate'>>
  disabled?: boolean
  numberLabel: string
  nameLabel: string
}>()

defineEmits<{
  'update:name': [value: string]
  'update:number': [value: string]
}>()
</script>

<template>
  <div
    class="team-setup-player grid grid-cols-[54px_minmax(0,1fr)_76px] gap-1.5 max-xs:grid-cols-[44px_minmax(0,1fr)_76px] max-xs:gap-1 [&_input]:w-full"
  >
    <input
      :value="player.jerseyNumber"
      class="team-setup-jersey-input text-center"
      type="text"
      inputmode="numeric"
      maxlength="2"
      :disabled="disabled"
      :aria-label="numberLabel"
      placeholder="#"
      @input="$emit('update:number', ($event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 2))"
    />
    <input
      :value="player.name"
      type="text"
      :disabled="disabled || player.statisticsPrivate"
      :aria-label="nameLabel"
      :placeholder="nameLabel"
      maxlength="60"
      @input="$emit('update:name', ($event.target as HTMLInputElement).value)"
    />
    <slot />
  </div>
</template>
