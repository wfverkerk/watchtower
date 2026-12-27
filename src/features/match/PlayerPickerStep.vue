<script setup lang="ts">
import { computed } from 'vue'
import {
  foulCode,
  isFoulCoachId,
  turnoverTypes,
  type FoulType,
  type Player,
  type ShotLocation,
  type StatType,
  type TurnoverType,
} from '../../domain/game'
import type { EventFlowStep } from '../../domain/eventFlow'
import { turnoverTypeAbbreviation, turnoverTypeLabelKey } from '../../i18n/actionLabel'
import { useLocale } from '../../i18n/useLocale'
import EventOptionButton from './EventOptionButton.vue'
import PlayerButton from './PlayerButton.vue'
import ShotLocationPicker from './ShotLocationPicker.vue'

const props = defineProps<{
  step: EventFlowStep | undefined
  action: { type: StatType; value: number }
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
  'select-player': [playerId: string]
  'select-assist': [playerId: string | 'none']
  'select-rebound': [playerId: string | 'opponent' | 'none']
  'update:shotLocation': [location: ShotLocation]
  'select-foul-type': [foulType: FoulType]
  'select-turnover-type': [turnoverType: TurnoverType]
}>()

const { t } = useLocale()
const assistCandidates = computed(() => props.players.filter((player) => player.id !== props.scorerId))
const foulOptions = computed<FoulType[]>(() => {
  if (isFoulCoachId(props.scorerId)) return ['C', 'D']
  const scorer = props.players.find((player) => player.id === props.scorerId)
  return scorer && !scorer.isOnCourt ? ['B', 'BD'] : ['P', 'U', 'T', 'D']
})
const personalLimitReached = computed(
  () => (props.playerFouls[props.scorerId] ?? 0) >= 5 && !(props.editing && props.foulType === 'P'),
)

function foulSubtitle(type: FoulType) {
  if (type === 'BD') return 'D'
  return type === 'B' || type === 'C' ? 'T' : type
}
</script>

<template>
  <template v-if="step === 'player'">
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
    <section v-else class="scoring-player-list">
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

  <section v-else-if="step === 'assist'" class="scoring-player-list" :aria-label="t('picker.chooseAssister')">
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

  <section v-else-if="step === 'rebound'" class="scoring-player-list" :aria-label="t('picker.reboundQuestion')">
    <div class="event-flow-grid grid grid-cols-3 gap-2">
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
    >
      {{ t('picker.noRebound') }}
    </button>
  </section>

  <ShotLocationPicker
    v-else-if="step === 'location'"
    :location="shotLocation"
    @update:location="emit('update:shotLocation', $event)"
  />

  <section v-else-if="step === 'foulType'" class="foul-type-picker" :aria-label="t('picker.foulType')">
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

  <section v-else-if="step === 'turnoverType'" class="foul-type-picker" :aria-label="t('picker.turnoverType')">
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
</template>
