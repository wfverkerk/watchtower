<script setup lang="ts">
import RosterPlayerRow from './RosterPlayerRow.vue'
import AppButton from '../../ui/AppButton.vue'

defineProps<{
  players: { id: string; name: string; jerseyNumber: string }[]
  title: string
  countLabel: string
  numberLabel: string
  nameLabel: string
  presentLabel: string
  addLabel: string
  removeLabel: string
  error?: string
}>()

const emit = defineEmits<{
  add: []
  remove: [id: string]
}>()
</script>

<template>
  <div class="team-setup-roster-heading mt-4 flex items-center justify-between gap-2">
    <h4 class="m-0 text-sm text-[#6f6d67]">{{ title }}</h4>
    <span class="text-2xs text-[#85827b]">{{ countLabel }}</span>
  </div>
  <div
    class="team-setup-player team-setup-column-heading mb-1 grid grid-cols-[54px_minmax(0,1fr)_76px] gap-1.5 text-2xs font-semibold text-muted max-xs:grid-cols-[44px_minmax(0,1fr)_76px] max-xs:gap-1 [&>span:first-child]:text-center [&>span:last-child]:text-center"
    aria-hidden="true"
  >
    <span>#</span><span>{{ nameLabel }}</span
    ><span>{{ presentLabel }}</span>
  </div>
  <div class="team-setup-roster grid gap-1.5">
    <RosterPlayerRow
      v-for="player in players"
      :key="player.id"
      :player="player"
      :number-label="numberLabel"
      :name-label="nameLabel"
      @update:number="player.jerseyNumber = $event"
      @update:name="player.name = $event"
    >
      <button
        class="team-setup-opponent-remove min-h-9 min-w-9 justify-self-center rounded-md border border-line bg-transparent text-base text-muted"
        type="button"
        :aria-label="removeLabel"
        :title="removeLabel"
        @click="emit('remove', player.id)"
      >
        ×
      </button>
    </RosterPlayerRow>
  </div>
  <AppButton class="mt-2 w-full" @click="emit('add')">{{ addLabel }}</AppButton>
  <p v-if="error" class="team-setup-error mt-2 text-xs text-[#b9472c]">{{ error }}</p>
</template>
