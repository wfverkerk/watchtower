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
  <section class="panel logging-panel min-h-[450px] p-[22px_23px] max-sm:min-h-0 max-sm:p-[19px_17px]">
    <div v-if="!gameStarted" class="section-title flex items-start justify-between [&_.eyebrow]:mb-[5px]">
      <div>
        <p class="eyebrow">{{ t('controls.prepare') }}</p>
        <h2>{{ t('controls.enterPlayers') }}</h2>
      </div>
      <span class="step-number font-display text-[11px] font-bold text-[#d9d5cd]">01</span>
    </div>

    <template v-if="!gameStarted">
      <div class="roster-heading mb-[7px] flex items-center justify-between">
        <p class="field-label m-0 text-[10px] font-semibold text-[#6f6d67]">{{ t('controls.roster', { side: t(teamId === 'home' ? 'controls.homeSide' : 'controls.awaySide') }) }}</p>
        <span class="text-[9px] text-[#a09e97]">{{ t('controls.onCourtCount', { count: teamPlayers.filter((player) => player.isOnCourt).length }) }}</span>
      </div>
      <ul v-if="teamPlayers.length" class="pregame-roster mb-2.5 grid max-h-[154px] list-none gap-1.5 overflow-y-auto p-0">
        <li v-for="player in teamPlayers" :key="player.id" class="flex justify-between gap-2 text-xs [&>span:last-child]:text-[10px] [&>span:last-child]:text-muted">
          <span>{{ player.jerseyNumber ? `#${player.jerseyNumber} ` : '' }}{{ displayPlayerName(player.name) }}</span>
          <span>{{ player.isOnCourt ? t('controls.court') : t('controls.bench') }}</span>
        </li>
      </ul>
      <p v-else class="roster-empty mb-2.5 rounded-md border border-dashed border-[#e8e6e1] p-3 text-[10px] leading-[1.5] text-[#97958e]">{{ t('controls.addRosterPrompt') }}</p>
      <div class="pregame-roster-actions flex flex-wrap gap-2">
        <button class="team-setup-secondary" type="button" @click="emit('edit-roster')">{{ t('scoreboard.editPlayers') }}</button>
        <button class="team-setup-secondary" type="button" @click="emit('edit-lineup')">{{ t('controls.chooseLineup') }}</button>
      </div>
      <p class="roster-requirement mt-[9px] text-[9px] leading-[1.5] text-[#97958e]">
        {{ awaitingFirstPeriod ? t('controls.firstPeriodRequirement') : canStart ? t('controls.startReady') : t('controls.startRequirement') }}
      </p>
    </template>

    <template v-else>
      <div class="action-group scoring-actions [&+&]:mt-[15px]">
        <p class="field-label action-label mb-[9px] block text-[10px] font-semibold text-[#6f6d67]">{{ t('controls.shots') }}</p>
        <div class="action-grid grid grid-cols-3 gap-2">
          <GameActionButton primary="+1" variant="scoring" :caption="mockupLabels ? 'Free Throw' : t('controls.freeThrowMade')" :aria-label="t('controls.freeThrowMade')" @click="emit('add-action', 'score', 1)" />
          <GameActionButton primary="+2" variant="scoring" :caption="mockupLabels ? '2PT Made' : t('controls.twoPointMade')" :aria-label="t('controls.twoPointMade')" @click="emit('add-action', 'score', 2)" />
          <GameActionButton primary="+3" variant="scoring" :caption="mockupLabels ? '3PT Made' : t('controls.threePointMade')" :aria-label="t('controls.threePointMade')" @click="emit('add-action', 'score', 3)" />
        </div>
      </div>
      <div class="action-group missed-actions [&+&]:mt-[15px]">
        <p class="field-label action-label mb-[9px] block text-[10px] font-semibold text-[#6f6d67]">{{ t('controls.shots') }}</p>
        <div class="action-grid grid grid-cols-3 gap-2">
          <GameActionButton primary="1" variant="missed" :caption="mockupLabels ? 'Gemist' : t('controls.freeThrowMissed')" :aria-label="t('controls.freeThrowMissed')" @click="emit('add-action', 'missed_shot', 1)" />
          <GameActionButton primary="2" variant="missed" :caption="mockupLabels ? 'Gemist' : t('controls.twoPointMissed')" :aria-label="t('controls.twoPointMissed')" @click="emit('add-action', 'missed_shot', 2)" />
          <GameActionButton primary="3" variant="missed" :caption="mockupLabels ? 'Gemist' : t('controls.threePointMissed')" :aria-label="t('controls.threePointMissed')" @click="emit('add-action', 'missed_shot', 3)" />
        </div>
      </div>
      <div class="action-group recovery-actions [&+&]:mt-[15px]">
        <p class="field-label action-label mb-[9px] block text-[10px] font-semibold text-[#6f6d67]">{{ t('controls.rebounds') }}</p>
        <div class="action-grid grid gap-2" :class="expertMode ? 'grid-cols-4' : 'grid-cols-3'">
          <GameActionButton primary="STL" :caption="t('controls.steal')" @click="emit('add-action', 'steal')" />
          <GameActionButton v-if="!expertMode" primary="REB" :caption="mockupLabels ? 'Rebound' : t('controls.rebound')" @click="emit('add-action', 'rebound')" />
          <GameActionButton v-if="expertMode" primary="REB" :caption="t('controls.offensive')" @click="emit('add-action', 'offensive_rebound')" />
          <GameActionButton v-if="expertMode" primary="REB" :caption="t('controls.defensive')" @click="emit('add-action', 'defensive_rebound')" />
          <GameActionButton primary="BLK" :caption="t('controls.block')" @click="emit('add-action', 'block')" />
        </div>
      </div>
      <div class="action-group incident-actions [&+&]:mt-[15px]">
        <p class="field-label action-label mb-[9px] block text-[10px] font-semibold text-[#6f6d67]">{{ t('controls.otherActions') }}</p>
        <div class="action-grid grid gap-2" :class="mockupLabels ? 'grid-cols-3' : 'grid-cols-2'">
          <GameActionButton primary="TO" variant="incident" :caption="mockupLabels ? 'Turnover' : t('controls.turnover')" @click="emit('add-action', 'turnover')" />
          <GameActionButton primary="FOUL" variant="incident" :caption="mockupLabels ? 'Personal' : t('controls.foul')" @click="emit('add-action', 'foul')" />
        </div>
      </div>
      <div class="action-group opponent-actions [&+&]:mt-[15px]">
        <p class="field-label action-label mb-[9px] block text-[10px] font-semibold text-[#6f6d67]">{{ t('scoreboard.opponentScore') }}</p>
        <div class="action-grid grid grid-cols-3 gap-2" role="group" :aria-label="t('scoreboard.opponentScore')">
          <GameActionButton
            v-for="value in ([1, 2, 3] as const)"
            :key="value"
            :primary="`+${value}`"
            variant="opponent"
            :caption="mockupLabels ? 'Opponent' : t('scoreboard.opponentScore')"
            :aria-label="t(value === 1 ? 'scoreboard.addOpponentPoint' : 'scoreboard.addOpponentPoints', { count: value })"
            @click="emit('opponent-score', value)"
          />
        </div>
      </div>
    </template>
  </section>
</template>
