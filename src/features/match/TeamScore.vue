<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Team } from '../../domain/game'
import { useLocale } from '../../i18n/useLocale'
import { teamColorPalette } from '../../composables/teamColors'
import { useOpponentTeams } from '../../composables/useOpponentTeams'
import { prettyClubName } from '../../services/opponentTeams'

const props = defineProps<{
  team: Team
  side: 'home' | 'away'
  points: number
  fouls: number
  notifications: { id: number; value: 1 | 2 | 3 }[]
  readOnly?: boolean
}>()

const emit = defineEmits<{
  'color-change': [teamId: string, color: string]
  'notification-end': [id: number]
}>()
const { t, displayTeamName } = useLocale()
const { teams: opponentTeams } = useOpponentTeams()
const paletteOpen = ref(false)
const canChangeColor = computed(() => !props.readOnly && !props.team.zoebas)
const clubName = computed(() => props.team.club ?? (props.team.zoebas ? 'Zoebas' : ''))
const clubLabel = computed(() => {
  return prettyClubName(opponentTeams.value, clubName.value)
})
const teamLabel = computed(() => {
  const name = displayTeamName(props.team)
  return clubName.value && clubName.value.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase() ? '' : name
})
const accessibleScoreLabel = computed(
  () => `${teamLabel.value || clubLabel.value || displayTeamName(props.team)}: ${props.points}`,
)

function chooseColor(teamId: string, color: string) {
  paletteOpen.value = false
  emit('color-change', teamId, color)
}
</script>

<template>
  <div
    class="team-score flex min-w-0 flex-col items-center [--team-name-size:16px] [--team-club-size:calc(var(--team-name-size)*0.85)] max-sm:[--team-name-size:13px] max-xs:[--team-name-size:12px]"
    :class="`${side}-score`"
    role="group"
    :aria-label="accessibleScoreLabel"
  >
    <div
      class="team-main flex max-w-full items-center justify-center gap-3"
      :class="{ 'flex-row-reverse': side === 'away' }"
    >
      <div class="team-identity flex min-w-0 flex-col items-center">
        <div class="team-club-row flex items-center justify-center gap-1.5">
          <button
            v-if="canChangeColor"
            type="button"
            class="team-color-button ui-team-color-control cursor-pointer p-0"
            :style="{ background: team.color }"
            :aria-expanded="paletteOpen ? 'true' : 'false'"
            :aria-label="t('scoreboard.teamColor')"
            @click="paletteOpen = !paletteOpen"
          ></button>
          <span
            v-else
            class="team-color-button ui-team-color-control"
            :style="{ background: team.color }"
            aria-hidden="true"
          ></span>
          <span
            v-if="clubLabel"
            class="team-club team-club-pretty break-anywhere text-center text-[var(--team-club-size)] leading-[1.2] font-bold opacity-75"
            :title="props.team.club ?? clubLabel"
            >{{ clubLabel }}</span
          >
          <span
            v-if="clubName"
            class="team-club team-club-full break-anywhere text-center text-[var(--team-club-size)] leading-[1.2] font-bold opacity-75"
            :title="clubName"
            >{{ clubName }}</span
          >
        </div>
        <div v-if="teamLabel || fouls >= 5" class="team-name-row flex max-w-full items-center gap-1.5">
          <span
            v-if="side === 'home' && fouls >= 5"
            class="foul-marker"
            role="img"
            :aria-label="t('scoreboard.teamFoulLimit')"
            :title="t('scoreboard.teamFoulLimit')"
          ></span>
          <span
            v-if="teamLabel"
            class="team-name w-auto max-w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-center font-display text-[var(--team-name-size)] font-semibold text-ink"
            :aria-label="t(side === 'home' ? 'scoreboard.homeName' : 'scoreboard.awayName')"
            :title="displayTeamName(props.team)"
            >{{ teamLabel }}</span
          >
          <span
            v-if="side === 'away' && fouls >= 5"
            class="foul-marker"
            role="img"
            :aria-label="t('scoreboard.teamFoulLimit')"
            :title="t('scoreboard.teamFoulLimit')"
          ></span>
        </div>
      </div>
      <div class="score-row flex max-w-full items-center justify-center gap-2.5 max-sm:gap-1.5">
        <div
          class="score-value relative mt-px font-display text-6xl leading-none max-sm:text-[clamp(2.625rem,12vw,3.625rem)]"
        >
          <strong>{{ points }}</strong>
          <span
            v-for="notification in notifications"
            :key="notification.id"
            class="score-increment absolute bottom-[60%] left-full z-1 text-base font-bold text-orange"
            :class="{ '!left-auto !right-full !text-blue': side === 'away' }"
            aria-hidden="true"
            @animationend="emit('notification-end', notification.id)"
            >+{{ notification.value }}</span
          >
        </div>
      </div>
    </div>
    <div
      v-if="paletteOpen && canChangeColor"
      class="team-color-palette flex flex-wrap justify-center gap-1.5 rounded-lg border border-line bg-panel p-1.5"
      role="group"
      :aria-label="t('scoreboard.teamColor')"
    >
      <button
        v-for="color in teamColorPalette"
        :key="color"
        type="button"
        class="team-color-swatch ui-team-swatch"
        :style="{ background: color }"
        :aria-pressed="color === team.color ? 'true' : 'false'"
        :aria-label="color"
        @click="chooseColor(team.id, color)"
      ></button>
    </div>
  </div>
</template>
