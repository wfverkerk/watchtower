<script setup lang="ts">
import { useLocale } from '../../i18n/useLocale'
import type { ShotLocation } from '../../domain/game'

const props = defineProps<{
  location: ShotLocation | null
}>()

const emit = defineEmits<{
  'update:location': [location: ShotLocation]
}>()

const { t } = useLocale()

// Court outline in SVG viewBox units (see the <rect class="court-outline"> below).
const COURT = { left: 15, top: 10, width: 270, height: 200 }

function selectOpponentSpot(event: MouseEvent) {
  if (event.detail === 0) {
    emit('update:location', { area: 'opponent', x: 50, y: 50 })
    return
  }

  const svg = (event.currentTarget as HTMLElement).querySelector('svg')
  const ctm = svg?.getScreenCTM()
  if (!svg || !ctm) return

  // Map the click into the SVG's viewBox space, the same space the marker is drawn in.
  const point = svg.createSVGPoint()
  point.x = event.clientX
  point.y = event.clientY
  const local = point.matrixTransform(ctm.inverse())
  const x = Math.round(Math.max(0, Math.min(100, ((local.x - COURT.left) / COURT.width) * 100)))
  const y = Math.round(Math.max(0, Math.min(100, ((local.y - COURT.top) / COURT.height) * 100)))
  emit('update:location', { area: 'opponent', x, y })
}

function moveOpponentSpot(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    emit('update:location', { area: 'opponent', x: 50, y: 50 })
    return
  }

  const changes = {
    ArrowLeft: [-5, 0],
    ArrowRight: [5, 0],
    ArrowUp: [0, -5],
    ArrowDown: [0, 5],
  } as const
  const change = changes[event.key as keyof typeof changes]
  if (!change) return

  event.preventDefault()
  const x = props.location?.area === 'opponent' ? props.location.x : 50
  const y = props.location?.area === 'opponent' ? props.location.y : 50
  emit('update:location', {
    area: 'opponent',
    x: Math.max(0, Math.min(100, x + change[0])),
    y: Math.max(0, Math.min(100, y + change[1])),
  })
}
</script>

<template>
  <section class="shot-location-picker min-w-0" :aria-label="t('picker.shotLocation')">
    <h3 class="mb-1.5 text-sm font-bold text-muted">{{ t('picker.shotLocation') }}</h3>
    <div
      class="shot-court-board relative aspect-[300/232] overflow-hidden rounded-lg border border-[#9a7958] bg-[#c5aa86]"
    >
      <button
        class="opponent-court absolute inset-x-0 top-0 bottom-[9%] block w-full touch-manipulation overflow-hidden border-0 bg-transparent p-0"
        type="button"
        :aria-label="t('picker.opponentCourt')"
        aria-describedby="shot-location-hint"
        @click="selectOpponentSpot"
        @keydown="moveOpponentSpot"
      >
        <svg viewBox="0 0 300 232" aria-hidden="true">
          <rect class="court-floor" x="3" y="3" width="294" height="226" rx="4" />
          <rect class="court-outline" x="15" y="10" width="270" height="200" />
          <rect class="court-own-half" x="16" y="211" width="268" height="17" />
          <path class="court-line" d="M 35 10 V 76 C 35 139, 86 166, 150 166 C 214 166, 265 139, 265 76 V 10" />
          <rect class="court-line" x="104" y="10" width="92" height="85" />
          <circle class="court-line" cx="150" cy="95" r="30" />
          <path class="court-restricted" d="M 138 37 A 12 12 0 0 0 162 37" />
          <circle class="court-line" cx="150" cy="29" r="7" />
          <path class="court-backboard" d="M 132 17 H 168" />
          <path class="court-midline" d="M 15 210 H 285" />
          <circle
            v-if="location?.area === 'opponent'"
            class="court-shot-marker"
            :cx="COURT.left + (location.x * COURT.width) / 100"
            :cy="COURT.top + (location.y * COURT.height) / 100"
            r="6"
          />
        </svg>
      </button>
      <button
        class="backcourt-strip absolute inset-x-0 bottom-0 h-[9%] min-h-5 w-full border-0 bg-transparent px-1 py-0 text-2xs font-bold text-[#fff3df] [&.selected]:bg-[rgb(71_140_89/90%)] [&.selected]:text-white"
        :class="{ selected: location?.area === 'own' }"
        type="button"
        :aria-pressed="location?.area === 'own'"
        aria-describedby="shot-location-hint"
        @click="emit('update:location', { area: 'own' })"
      >
        {{ t('picker.backcourt') }}
      </button>
    </div>
    <p id="shot-location-hint" class="shot-location-hint mt-1 text-2xs leading-[1.3] text-muted">
      {{
        location?.area === 'own'
          ? t('picker.backcourtSelected')
          : location?.area === 'opponent'
            ? t('picker.locationSelected', { x: location.x, y: location.y })
            : t('picker.courtInstruction')
      }}
    </p>
  </section>
</template>
