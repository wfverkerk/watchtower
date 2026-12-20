<script setup lang="ts">
import { computed } from 'vue'
import { getActionTranslation } from '../../i18n/actionLabel'
import { isAppLocale, useLocale } from '../../i18n/useLocale'
import type { FoulType, Player, ShotLocation, StatType, TurnoverType } from '../../domain/game'
import type { EventFlowStep } from '../../domain/eventFlow'
import PlayerPickerStep from './PlayerPickerStep.vue'
import BaseDialog from '../../ui/BaseDialog.vue'
import DialogHeader from '../../ui/DialogHeader.vue'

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
const questionLabel = computed(() => {
  switch (currentStep.value) {
    case 'player':
      if (props.editing) return t('picker.changePlayer')
      if (props.action.type === 'score') return t('picker.chooseScorer')
      return props.action.type === 'missed_shot' ? t('picker.missedBy') : t('picker.choosePlayerLabel')
    case 'assist':
      return t('picker.chooseAssister')
    case 'rebound':
      return t('picker.reboundQuestion')
    case 'location':
      return t('picker.flowLocation')
    case 'foulType':
      return t('picker.foulType')
    case 'turnoverType':
      return t('picker.turnoverType')
    default:
      return ''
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
    :label="
      t(action.type === 'score' ? 'picker.scoringDialog' : 'picker.playerDialog', {
        team: teamName,
        action: actionLabel(action),
      })
    "
    close-on-backdrop
    @close="emit('cancel')"
  >
    <div v-if="flow.length > 1" class="event-flow-progress mb-2.5">
      <div class="event-flow-meta mb-1.5 flex items-center justify-between gap-2 text-xs font-bold text-muted">
        <button
          v-if="stepIndex > 0"
          type="button"
          class="event-flow-back border-0 bg-transparent p-0 text-xs font-bold text-orange"
          @click="emit('go-to-step', stepIndex - 1)"
        >
          {{ t('picker.back') }}
        </button>
        <span>{{ t('picker.flowStep', { step: stepIndex + 1, total: flow.length }) }}</span>
      </div>
      <div
        class="event-flow-bar h-1.5 overflow-hidden rounded-sm bg-line"
        role="progressbar"
        :aria-label="t('picker.flowProgress')"
        :aria-valuemin="1"
        :aria-valuemax="flow.length"
        :aria-valuenow="stepIndex + 1"
      >
        <span
          class="event-flow-fill block h-full rounded-sm bg-orange transition-[width] duration-200"
          :style="{ width: `${progressPercent}%` }"
        />
      </div>
    </div>

    <DialogHeader
      :eyebrow="`${teamName} · ${actionLabel(action)}`"
      :title="questionLabel"
      title-id="player-picker-title"
    />

    <PlayerPickerStep
      :step="currentStep"
      :action="action"
      :players="players"
      :scorer-id="scorerId"
      :assist-player-id="assistPlayerId"
      :rebound-id="reboundId"
      :shot-location="shotLocation"
      :editing="editing"
      :foul-type="foulType"
      :turnover-type="turnoverType"
      :player-fouls="playerFouls"
      @select-player="emit('select-player', $event)"
      @select-assist="emit('select-assist', $event)"
      @select-rebound="emit('select-rebound', $event)"
      @update:shot-location="emit('update:shotLocation', $event)"
      @select-foul-type="emit('select-foul-type', $event)"
      @select-turnover-type="emit('select-turnover-type', $event)"
    />

    <div
      v-if="flow.length > 1 && action.type !== 'turnover'"
      class="scoring-picker-footer mt-3 grid grid-cols-[1fr_1.4fr] gap-2"
    >
      <button
        class="picker-cancel min-h-11 w-full rounded-lg border border-line bg-[#faf9f7] text-xs font-semibold text-[#66645e]"
        @click="emit('cancel')"
      >
        {{ t('picker.cancel') }}
      </button>
      <button
        class="picker-confirm min-h-11 rounded-lg border-0 bg-orange text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-[#e8e6e1] disabled:text-[#aaa79f]"
        :disabled="!scorerId"
        @click="emit('finish')"
      >
        {{ t('picker.submit') }}
      </button>
    </div>
  </BaseDialog>
</template>
