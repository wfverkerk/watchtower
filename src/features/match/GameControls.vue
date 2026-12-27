<script setup lang="ts">
import { useLocale } from '../../i18n/useLocale'
import type { Player, StatType } from '../../domain/game'
import GameActionButton from './GameActionButton.vue'

const { t, displayPlayerName } = useLocale()

defineProps<{
  teamId: string
  teamPlayers: Player[]
  gameStarted: boolean
  canStart: boolean
  awaitingFirstPeriod: boolean
  expertMode: boolean
  mockupLabels?: boolean
}>()

const emit = defineEmits<{
  'edit-roster': []
  'edit-lineup': []
  'add-action': [type: StatType, value?: number]
  'opponent-score': [value: 1 | 2 | 3]
}>()
</script>

<template>
  <section class="panel logging-panel min-h-112 p-[1.375rem_1.4375rem] max-sm:min-h-0 max-sm:p-[1.1875rem_1.0625rem]">
    <div v-if="!gameStarted" class="section-title flex items-start justify-between [&_.eyebrow]:mb-1">
      <div>
        <p class="eyebrow">{{ t('controls.prepare') }}</p>
        <h2>{{ t('controls.enterPlayers') }}</h2>
      </div>
      <span class="step-number font-display text-xs font-bold text-[#d9d5cd]">01</span>
    </div>

    <template v-if="!gameStarted">
      <div class="roster-heading mb-2 flex items-center justify-between">
        <p class="field-label m-0 text-2xs font-semibold text-[#6f6d67]">
          {{ t('controls.roster', { side: t(teamId === 'home' ? 'controls.homeSide' : 'controls.awaySide') }) }}
        </p>
        <span class="text-2xs text-[#a09e97]">{{
          t('controls.onCourtCount', { count: teamPlayers.filter((player) => player.isOnCourt).length })
        }}</span>
      </div>
      <ul v-if="teamPlayers.length" class="pregame-roster mb-2.5 grid max-h-38.5 list-none gap-1.5 overflow-y-auto p-0">
        <li
          v-for="player in teamPlayers"
          :key="player.id"
          class="flex justify-between gap-2 text-xs [&>span:last-child]:text-2xs [&>span:last-child]:text-muted"
        >
          <span>{{ player.jerseyNumber ? `#${player.jerseyNumber} ` : '' }}{{ displayPlayerName(player.name) }}</span>
          <span>{{ player.isOnCourt ? t('controls.court') : t('controls.bench') }}</span>
        </li>
      </ul>
      <p
        v-else
        class="roster-empty mb-2.5 rounded-md border border-dashed border-[#e8e6e1] p-3 text-2xs leading-[1.5] text-[#97958e]"
      >
        {{ t('controls.addRosterPrompt') }}
      </p>
      <div class="pregame-roster-actions flex flex-wrap gap-2">
        <button class="team-setup-secondary" type="button" @click="emit('edit-roster')">
          {{ t('scoreboard.editPlayers') }}
        </button>
        <button class="team-setup-secondary" type="button" @click="emit('edit-lineup')">
          {{ t('controls.chooseLineup') }}
        </button>
      </div>
      <p class="roster-requirement mt-2 text-2xs leading-[1.5] text-[#97958e]">
        {{
          awaitingFirstPeriod
            ? t('controls.firstPeriodRequirement')
            : canStart
              ? t('controls.startReady')
              : t('controls.startRequirement')
        }}
      </p>
    </template>

    <template v-else>
      <div class="action-group scoring-actions [&+&]:mt-4">
        <p class="field-label action-label mb-2 block text-2xs font-semibold text-[#6f6d67]">
          {{ t('controls.shots') }}
        </p>
        <div class="action-grid grid grid-cols-3 gap-2">
          <GameActionButton
            primary="+1"
            variant="scoring"
            :caption="mockupLabels ? 'Free Throw' : t('controls.freeThrowMade')"
            :aria-label="t('controls.freeThrowMade')"
            @click="emit('add-action', 'score', 1)"
          />
          <GameActionButton
            primary="+2"
            variant="scoring"
            :caption="mockupLabels ? '2PT Made' : t('controls.twoPointMade')"
            :aria-label="t('controls.twoPointMade')"
            @click="emit('add-action', 'score', 2)"
          />
          <GameActionButton
            primary="+3"
            variant="scoring"
            :caption="mockupLabels ? '3PT Made' : t('controls.threePointMade')"
            :aria-label="t('controls.threePointMade')"
            @click="emit('add-action', 'score', 3)"
          />
        </div>
      </div>
      <div class="action-group missed-actions [&+&]:mt-4">
        <p class="field-label action-label mb-2 block text-2xs font-semibold text-[#6f6d67]">
          {{ t('controls.shots') }}
        </p>
        <div class="action-grid grid grid-cols-3 gap-2">
          <GameActionButton
            primary="1"
            variant="missed"
            :caption="mockupLabels ? 'Gemist' : t('controls.freeThrowMissed')"
            :aria-label="t('controls.freeThrowMissed')"
            @click="emit('add-action', 'missed_shot', 1)"
          />
          <GameActionButton
            primary="2"
            variant="missed"
            :caption="mockupLabels ? 'Gemist' : t('controls.twoPointMissed')"
            :aria-label="t('controls.twoPointMissed')"
            @click="emit('add-action', 'missed_shot', 2)"
          />
          <GameActionButton
            primary="3"
            variant="missed"
            :caption="mockupLabels ? 'Gemist' : t('controls.threePointMissed')"
            :aria-label="t('controls.threePointMissed')"
            @click="emit('add-action', 'missed_shot', 3)"
          />
        </div>
      </div>
      <div class="action-group recovery-actions [&+&]:mt-4">
        <p class="field-label action-label mb-2 block text-2xs font-semibold text-[#6f6d67]">
          {{ t('controls.rebounds') }}
        </p>
        <div class="action-grid grid grid-cols-3 gap-2">
          <GameActionButton primary="STL" :caption="t('controls.steal')" @click="emit('add-action', 'steal')" />
          <GameActionButton
            primary="REB"
            :caption="mockupLabels ? 'Rebound' : t('controls.rebound')"
            @click="emit('add-action', 'rebound')"
          />
          <GameActionButton primary="BLK" :caption="t('controls.block')" @click="emit('add-action', 'block')" />
        </div>
      </div>
      <div class="action-group incident-actions [&+&]:mt-4">
        <p class="field-label action-label mb-2 block text-2xs font-semibold text-[#6f6d67]">
          {{ t('controls.otherActions') }}
        </p>
        <div class="action-grid grid grid-cols-3 gap-2">
          <GameActionButton
            primary="A"
            variant="assist"
            :caption="t('controls.assist')"
            @click="emit('add-action', 'assist')"
          />
          <GameActionButton
            primary="TO"
            variant="incident"
            :caption="mockupLabels ? 'Turnover' : t('controls.turnover')"
            @click="emit('add-action', 'turnover')"
          />
          <GameActionButton
            primary="FOUL"
            variant="incident"
            :caption="mockupLabels ? 'Personal' : t('controls.foul')"
            @click="emit('add-action', 'foul')"
          />
        </div>
      </div>
      <div class="action-group opponent-actions [&+&]:mt-4">
        <p class="field-label action-label mb-2 block text-2xs font-semibold text-[#6f6d67]">
          {{ t('scoreboard.opponentScore') }}
        </p>
        <div class="action-grid grid grid-cols-3 gap-2" role="group" :aria-label="t('scoreboard.opponentScore')">
          <GameActionButton
            v-for="value in [1, 2, 3] as const"
            :key="value"
            :primary="`+${value}`"
            variant="opponent"
            :caption="mockupLabels ? 'Opponent' : t('scoreboard.opponentScore')"
            :aria-label="
              t(value === 1 ? 'scoreboard.addOpponentPoint' : 'scoreboard.addOpponentPoints', { count: value })
            "
            @click="emit('opponent-score', value)"
          />
        </div>
      </div>
    </template>
  </section>
</template>
