<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Team } from '../domain/game'
import { useLocale } from '../i18n/useLocale'
import { teamColorPalette } from '../composables/teamColors'

const props = defineProps<{
  team: Team
  side: 'home' | 'away'
  points: number
  fouls: number
  notifications: { id: number; value: 1 | 2 | 3 }[]
  readOnly?: boolean
}>()

const emit = defineEmits<{
  'name-change': [teamId: string, name: string]
  'color-change': [teamId: string, color: string]
  'notification-end': [id: number]
}>()
const { t, displayTeamName } = useLocale()
const paletteOpen = ref(false)
const canChangeColor = computed(() => !props.readOnly && !props.team.zoebas)
const clubLabel = computed(() => {
  const club = props.team.club ?? (props.team.zoebas ? 'Zoebas' : '')
  return club && club !== props.team.name ? club : ''
})

function chooseColor(teamId: string, color: string) {
  paletteOpen.value = false
  emit('color-change', teamId, color)
}
</script>

<template>
  <div class="team-score flex min-w-0 flex-col items-center [--team-name-size:16px] [--team-club-size:calc(var(--team-name-size)*0.85)] max-sm:[--team-name-size:13px] max-xs:[--team-name-size:12px]" :class="`${side}-score`">
    <div class="team-main flex max-w-full items-center justify-center gap-3" :class="{ 'flex-row-reverse': side === 'away' }">
      <div class="team-identity flex min-w-0 flex-col items-center">
        <div class="team-club-row flex items-center justify-center gap-1.5">
          <button v-if="canChangeColor" type="button" class="team-color-button size-[var(--team-club-size)] shrink-0 cursor-pointer rounded-full border-2 border-panel p-0 shadow-[0_0_0_1px_var(--line)]" :style="{ background: team.color }" :aria-expanded="paletteOpen ? 'true' : 'false'" :aria-label="t('scoreboard.teamColor')" @click="paletteOpen = !paletteOpen"></button>
          <span v-else class="team-color-button size-[var(--team-club-size)] shrink-0 rounded-full border-2 border-panel shadow-[0_0_0_1px_var(--line)]" :style="{ background: team.color }" aria-hidden="true"></span>
          <span v-if="clubLabel" class="team-club break-anywhere text-center text-[var(--team-club-size)] leading-[1.2] font-bold opacity-75">{{ clubLabel }}</span>
        </div>
        <input
          class="team-name mt-0.5 w-auto max-w-full rounded-[5px] border border-transparent bg-transparent px-1.5 py-0.5 text-center font-display text-[var(--team-name-size)] font-semibold text-ink hover:border-line focus:border-line"
          :size="Math.max(displayTeamName(team).length, 4)"
          :value="displayTeamName(team)"
          :readonly="readOnly"
          :aria-label="t(side === 'home' ? 'scoreboard.homeName' : 'scoreboard.awayName')"
          @input="emit('name-change', team.id, ($event.target as HTMLInputElement).value)"
        >
        <span v-if="fouls >= 5" class="foul-marker mt-[3px]" role="img" :aria-label="t('scoreboard.teamFoulLimit')" :title="t('scoreboard.teamFoulLimit')"></span>
      </div>
      <div class="score-row flex max-w-full items-center justify-center gap-2.5 max-sm:gap-1.5">
        <div class="score-value relative mt-px font-display text-[64px] leading-none max-sm:text-[clamp(42px,12vw,58px)]">
          <strong>{{ points }}</strong>
          <span v-for="notification in notifications" :key="notification.id" class="score-increment absolute bottom-[60%] left-full z-1 text-base font-bold text-orange" :class="{ '!left-auto !right-full !text-blue': side === 'away' }" aria-hidden="true" @animationend="emit('notification-end', notification.id)">+{{ notification.value }}</span>
        </div>
      </div>
    </div>
    <div v-if="paletteOpen && canChangeColor" class="team-color-palette flex flex-wrap justify-center gap-1.5 rounded-lg border border-line bg-panel p-1.5" role="group" :aria-label="t('scoreboard.teamColor')">
      <button v-for="color in teamColorPalette" :key="color" type="button" class="team-color-swatch size-5 cursor-pointer rounded-full border-2 border-transparent p-0 aria-pressed:border-ink" :style="{ background: color }" :aria-pressed="color === team.color ? 'true' : 'false'" :aria-label="color" @click="chooseColor(team.id, color)"></button>
    </div>
  </div>
</template>
