<script setup lang="ts">
import { computed } from 'vue'
import { isFoulCoachId, type Player } from '../../domain/game'
import { useLocale } from '../../i18n/useLocale'
import FoulMarker from './FoulMarker.vue'

const props = withDefaults(
  defineProps<{
    player: Player
    foulCount?: number
    selected?: boolean
    variant?: 'row' | 'tile'
    noAssist?: boolean
    showFouls?: boolean
    showPressed?: boolean
  }>(),
  {
    foulCount: 0,
    selected: false,
    variant: 'row',
    noAssist: false,
    showFouls: true,
    showPressed: true,
  },
)

const { t, displayPlayerName } = useLocale()
const jersey = computed(() => (isFoulCoachId(props.player.id) ? 'C' : props.player.jerseyNumber || '—'))
</script>

<template>
  <button
    v-if="variant === 'tile'"
    type="button"
    class="event-flow-player ui-player-tile"
    :data-selected="selected"
    :aria-pressed="showPressed ? selected : undefined"
  >
    <span class="event-flow-number font-display text-2xl leading-none font-bold text-orange">{{ jersey }}</span>
    <span class="event-flow-name line-clamp-3 max-w-full break-anywhere text-sm leading-[1.2] font-semibold">{{
      displayPlayerName(player.name)
    }}</span>
    <FoulMarker v-if="showFouls && !isFoulCoachId(player.id)" :count="foulCount" />
    <slot />
  </button>
  <button
    v-else
    type="button"
    class="player-choice picker-player ui-player-row"
    :data-selected="selected"
    :aria-pressed="showPressed ? selected : undefined"
  >
    <span
      v-if="!noAssist"
      class="jersey-number grid h-auto w-8 flex-[0_0_30px] self-stretch place-items-center rounded-l-[5px] rounded-r-none bg-[#422d28] font-display text-xs font-bold text-[#ffad86]"
      >{{ jersey }}</span
    >
    <span
      class="player-choice-name ml-1.5 min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-xs leading-[1.15] font-semibold"
      >{{ noAssist ? t('picker.noAssist') : displayPlayerName(player.name) }}</span
    >
    <FoulMarker v-if="showFouls && !noAssist" :count="foulCount" />
    <slot />
  </button>
</template>
