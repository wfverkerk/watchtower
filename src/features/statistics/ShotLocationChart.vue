<script setup lang="ts">
import type { GameAction } from '../../domain/game'
import { computed } from 'vue'
import { useLocale } from '../../i18n/useLocale'

const props = defineProps<{ actions: GameAction[]; playerId: string }>()
const { t } = useLocale()
const shots = computed(() =>
  props.actions.filter(
    (action) =>
      action.playerId === props.playerId &&
      (action.type === 'score' || action.type === 'missed_shot') &&
      action.value > 1,
  ),
)
const locatedShots = computed(() => shots.value.filter((shot) => shot.shotLocation?.area === 'opponent'))
const backcourtShots = computed(() => shots.value.filter((shot) => shot.shotLocation?.area === 'own'))
const unlocatedShots = computed(() => shots.value.filter((shot) => !shot.shotLocation))
const left = 15
const top = 10
const width = 270
const height = 200

function markerLabel(shot: GameAction) {
  return `${t(shot.type === 'score' ? 'report.shotMade' : 'report.shotMissed')} · ${shot.value}`
}
</script>

<template>
  <section class="shot-chart" :aria-label="t('report.shotMap')">
    <svg class="shot-chart-court" viewBox="0 0 300 232" role="img" :aria-label="t('report.shotMapAria')">
      <rect class="court-floor" x="3" y="3" width="294" height="226" rx="8" />
      <rect class="court-outline" x="15" y="10" width="270" height="200" />
      <path class="court-line" d="M 35 10 V 76 C 35 139, 86 166, 150 166 C 214 166, 265 139, 265 76 V 10" />
      <rect class="court-line" x="104" y="10" width="92" height="85" />
      <circle class="court-line" cx="150" cy="95" r="30" />
      <path class="court-restricted" d="M 138 37 A 12 12 0 0 0 162 37" />
      <circle class="court-line" cx="150" cy="29" r="7" />
      <path class="court-backboard" d="M 132 17 H 168" />
      <path class="court-midline" d="M 15 210 H 285" />
      <g v-for="(shot, index) in locatedShots" :key="shot.id">
        <circle
          v-if="shot.type === 'score'"
          class="shot-chart-made"
          :cx="left + ((shot.shotLocation?.area === 'opponent' ? shot.shotLocation.x : 50) * width) / 100"
          :cy="top + ((shot.shotLocation?.area === 'opponent' ? shot.shotLocation.y : 50) * height) / 100"
          r="7"
        >
          <title>{{ markerLabel(shot) }}</title>
        </circle>
        <g
          v-else
          class="shot-chart-missed"
          :transform="`translate(${left + ((shot.shotLocation?.area === 'opponent' ? shot.shotLocation.x : 50) * width) / 100} ${top + ((shot.shotLocation?.area === 'opponent' ? shot.shotLocation.y : 50) * height) / 100})`"
        >
          <title>{{ markerLabel(shot) }} {{ index + 1 }}</title>
          <path d="M -6 -6 L 6 6 M 6 -6 L -6 6" />
        </g>
      </g>
    </svg>
    <div class="shot-chart-legend">
      <span><i class="shot-chart-dot made" /> {{ t('report.shotMade') }}</span>
      <span><i class="shot-chart-dot missed" /> {{ t('report.shotMissed') }}</span>
      <span v-if="backcourtShots.length">{{ t('report.backcourtShots', { count: backcourtShots.length }) }}</span>
    </div>
    <p v-if="unlocatedShots.length" class="shot-chart-note">
      {{ t('report.missingLocations', { count: unlocatedShots.length }) }}
    </p>
  </section>
</template>
