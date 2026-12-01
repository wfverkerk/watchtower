<script setup lang="ts">
import { computed } from 'vue'
import { getActionTranslation, turnoverTypeAbbreviation, turnoverTypeLabelKey } from '../i18n/actionLabel'
import { isAppLocale, useLocale } from '../i18n/useLocale'
import { foulCode, isFoulCoachId, turnoverTypes, type FoulType, type Player, type ShotLocation, type StatType, type TurnoverType } from '../domain/game'
import type { EventFlowStep } from '../domain/eventFlow'
import ShotLocationPicker from './ShotLocationPicker.vue'
import PlayerButton from './PlayerButton.vue'
import BaseDialog from './BaseDialog.vue'
import DialogHeader from './DialogHeader.vue'
import EventOptionButton from './EventOptionButton.vue'

type PendingAction = { type: StatType; value: number }

const { t, locale } = useLocale()

// One question per step; the flow itself is driven by the session composable.
const props = defineProps<{
  action: PendingAction
  flow: EventFlowStep[]
  stepIndex: number
  teamName: string
  players: Player[]
  scorerId: string
  assistPlayerId: string | 'none' | null
  reboundId: string | 'opponent' | 'none' | null
  shotLocation: ShotLocation | null
  editing: boolean
  foulType: FoulType | null
  turnoverType: TurnoverType
  playerFouls: Record<string, number>
}>()

const emit = defineEmits<{
  cancel: []
  'go-to-step': [index: number]
  'select-player': [playerId: string]
  'select-assist': [playerId: string | 'none']
  'select-rebound': [playerId: string | 'opponent' | 'none']
  'update:shotLocation': [location: ShotLocation]
  'select-foul-type': [foulType: FoulType]
  'select-turnover-type': [turnoverType: TurnoverType]
  finish: []
}>()

const currentStep = computed(() => props.flow[props.stepIndex])
const progressPercent = computed(() => ((props.stepIndex + 1) / props.flow.length) * 100)
const assistCandidates = computed(() => props.players.filter((player) => player.id !== props.scorerId))
// A coach can get C or D, a bench player B or D, and a field player P, U, T or D.
const foulOptions = computed<FoulType[]>(() => {
  if (isFoulCoachId(props.scorerId)) return ['C', 'D']
  const scorer = props.players.find((player) => player.id === props.scorerId)
  return scorer && !scorer.isOnCourt ? ['B', 'BD'] : ['P', 'U', 'T', 'D']
})
const personalLimitReached = computed(() => (props.playerFouls[props.scorerId] ?? 0) >= 5 && !(props.editing && props.foulType === 'P'))
function foulSubtitle(type: FoulType) {
  if (type === 'BD') return 'D'
  return type === 'B' || type === 'C' ? 'T' : type
}
const questionLabel = computed(() => {
  switch (currentStep.value) {
    case 'player':
      if (props.editing) return t('picker.changePlayer')
      if (props.action.type === 'score') return t('picker.chooseScorer')
      return props.action.type === 'missed_shot' ? t('picker.missedBy') : t('picker.choosePlayerLabel')
    case 'assist': return t('picker.chooseAssister')
    case 'rebound': return t('picker.reboundQuestion')
    case 'location': return t('picker.flowLocation')
    case 'foulType': return t('picker.foulType')
    case 'turnoverType': return t('picker.turnoverType')
    default: return ''
  }
})

function actionLabel(action: PendingAction) {
  const { key, params } = getActionTranslation(action, isAppLocale(locale.value) ? locale.value : 'nl')
  return t(key, params ?? {})
}
</script>

<template>
  <BaseDialog
    variant="player"
    labelledby="player-picker-title"
    :label="t(action.type === 'score' ? 'picker.scoringDialog' : 'picker.playerDialog', { team: teamName, action: actionLabel(action) })"
    close-on-backdrop
    @close="emit('cancel')"
  >
      <div v-if="flow.length > 1" class="event-flow-progress mb-2.5">
        <div class="event-flow-meta mb-1.5 flex items-center justify-between gap-2 text-[11px] font-bold text-muted">
          <button v-if="stepIndex > 0" type="button" class="event-flow-back border-0 bg-transparent p-0 text-[11px] font-bold text-orange" @click="emit('go-to-step', stepIndex - 1)">{{ t('picker.back') }}</button>
          <span>{{ t('picker.flowStep', { step: stepIndex + 1, total: flow.length }) }}</span>
        </div>
        <div
          class="event-flow-bar h-1.5 overflow-hidden rounded-[3px] bg-line"
          role="progressbar"
          :aria-label="t('picker.flowProgress')"
          :aria-valuemin="1"
          :aria-valuemax="flow.length"
          :aria-valuenow="stepIndex + 1"
        >
          <span class="event-flow-fill block h-full rounded-[3px] bg-orange transition-[width] duration-200" :style="{ width: `${progressPercent}%` }" />
        </div>
      </div>

      <DialogHeader :eyebrow="`${teamName} · ${actionLabel(action)}`" :title="questionLabel" title-id="player-picker-title" />

      <template v-if="currentStep === 'player'">
        <template v-if="action.type === 'foul'">
          <section class="scoring-player-list" :aria-label="t('picker.fieldPlayers')">
            <h3>{{ t('picker.fieldPlayers') }}</h3>
            <div class="event-flow-grid grid grid-cols-3 gap-2">
              <PlayerButton
                v-for="player in players.filter((item) => item.isOnCourt)"
                :key="player.id"
                :player="player"
                variant="tile"
                :foul-count="playerFouls[player.id] ?? 0"
                :selected="scorerId === player.id"
                @click="emit('select-player', player.id)"
              />
            </div>
          </section>
          <section class="scoring-player-list" :aria-label="t('picker.benchAndCoaches')">
            <h3>{{ t('picker.benchAndCoaches') }}</h3>
            <div class="event-flow-grid grid grid-cols-3 gap-2">
              <PlayerButton
                v-for="player in players.filter((item) => !item.isOnCourt)"
                :key="player.id"
                :player="player"
                variant="tile"
                :foul-count="playerFouls[player.id] ?? 0"
                :selected="scorerId === player.id"
                @click="emit('select-player', player.id)"
              />
            </div>
          </section>
        </template>
        <section v-else class="scoring-player-list" :aria-label="questionLabel">
          <div class="event-flow-grid grid grid-cols-3 gap-2">
            <PlayerButton
              v-for="player in players"
              :key="player.id"
              :player="player"
              variant="tile"
              :foul-count="playerFouls[player.id] ?? 0"
              :selected="scorerId === player.id"
              @click="emit('select-player', player.id)"
            />
          </div>
        </section>
      </template>

      <section v-else-if="currentStep === 'assist'" class="scoring-player-list" :aria-label="t('picker.chooseAssister')">
        <div class="event-flow-grid grid grid-cols-3 gap-2">
          <EventOptionButton
            :label="t('picker.noAssist')"
            special
            :selected="assistPlayerId === 'none'"
            :aria-pressed="assistPlayerId === 'none'"
            @click="emit('select-assist', 'none')"
          />
          <PlayerButton
            v-for="player in assistCandidates"
            :key="player.id"
            :player="player"
            variant="tile"
            :foul-count="playerFouls[player.id] ?? 0"
            :selected="assistPlayerId === player.id"
            @click="emit('select-assist', player.id)"
          />
        </div>
      </section>

      <section v-else-if="currentStep === 'rebound'" class="scoring-player-list" :aria-label="t('picker.reboundQuestion')">
        <div class="event-flow-grid">
          <PlayerButton
            v-for="player in players"
            :key="player.id"
            :player="player"
            variant="tile"
            :foul-count="playerFouls[player.id] ?? 0"
            :selected="reboundId === player.id"
            @click="emit('select-rebound', player.id)"
          />
          <EventOptionButton
            :label="t('picker.reboundOpponent')"
            special
            :selected="reboundId === 'opponent'"
            :aria-pressed="reboundId === 'opponent'"
            @click="emit('select-rebound', 'opponent')"
          />
        </div>
        <button
          type="button"
          class="event-flow-extra mt-2 min-h-12 w-full rounded-lg border border-line bg-panel text-sm font-semibold text-muted [&.selected]:border-orange [&.selected]:bg-[color-mix(in_srgb,var(--orange)_12%,var(--panel))] [&.selected]:text-ink"
          :class="{ selected: reboundId === 'none' }"
          :aria-pressed="reboundId === 'none'"
          @click="emit('select-rebound', 'none')"
        >{{ t('picker.noRebound') }}</button>
      </section>

      <ShotLocationPicker
        v-else-if="currentStep === 'location'"
        :location="shotLocation"
        @update:location="emit('update:shotLocation', $event)"
      />

      <section v-else-if="currentStep === 'foulType'" class="foul-type-picker" :aria-label="t('picker.foulType')">
        <div class="event-flow-grid grid grid-cols-3 gap-2">
          <EventOptionButton
            v-for="type in foulOptions"
            :key="type"
            :code="foulCode(type)"
            :label="t(`picker.foulTypes.${foulSubtitle(type)}`)"
            :selected="foulType === type"
            :disabled="type === 'P' && personalLimitReached"
            :aria-pressed="foulType === type"
            @click="emit('select-foul-type', type)"
          />
        </div>
      </section>

      <section v-else-if="currentStep === 'turnoverType'" class="foul-type-picker" :aria-label="t('picker.turnoverType')">
        <div class="event-flow-grid grid grid-cols-3 gap-2">
          <EventOptionButton
            v-for="type in turnoverTypes"
            :key="type"
            :code="turnoverTypeAbbreviation(type) ?? ''"
            :label="t(turnoverTypeLabelKey(type))"
            :selected="turnoverType === type"
            :aria-pressed="turnoverType === type"
            @click="emit('select-turnover-type', type)"
          />
        </div>
      </section>

      <div v-if="flow.length > 1 && action.type !== 'turnover'" class="scoring-picker-footer mt-3 grid grid-cols-[1fr_1.4fr] gap-2">
        <button class="picker-cancel min-h-11 w-full rounded-[7px] border border-line bg-[#faf9f7] text-xs font-semibold text-[#66645e]" @click="emit('cancel')">{{ t('picker.cancel') }}</button>
        <button class="picker-confirm min-h-11 rounded-[7px] border-0 bg-orange text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-[#e8e6e1] disabled:text-[#aaa79f]" :disabled="!scorerId" @click="emit('finish')">{{ t('picker.submit') }}</button>
      </div>
  </BaseDialog>
</template>

