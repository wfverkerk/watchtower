<script setup lang="ts">
import { computed } from 'vue'
import { isFoulCoachId, type Player } from '../domain/game'
import { useLocale } from '../i18n/useLocale'
import FoulMarker from './FoulMarker.vue'

const props = withDefaults(defineProps<{
  player: Player
  foulCount?: number
  selected?: boolean
  variant?: 'row' | 'tile'
  noAssist?: boolean
  showFouls?: boolean
  showPressed?: boolean
}>(), {
  foulCount: 0,
  selected: false,
  variant: 'row',
  noAssist: false,
  showFouls: true,
  showPressed: true,
})

const { t, displayPlayerName } = useLocale()
const jersey = computed(() => isFoulCoachId(props.player.id) ? 'C' : (props.player.jerseyNumber || '—'))
</script>

<template>
  <button
    v-if="variant === 'tile'"
    type="button"
    class="event-flow-player relative grid min-h-[84px] content-center justify-items-center gap-1 rounded-lg border border-line bg-panel px-1.5 py-2 text-center text-ink active:bg-[color-mix(in_srgb,var(--orange)_8%,var(--panel))] [&.selected]:border-orange [&.selected]:bg-[color-mix(in_srgb,var(--orange)_12%,var(--panel))]"
    :class="{ selected }"
    :aria-pressed="showPressed ? selected : undefined"
  >
    <span class="event-flow-number font-display text-[26px] leading-none font-bold text-orange">{{ jersey }}</span>
    <span class="event-flow-name line-clamp-3 max-w-full break-anywhere text-sm leading-[1.2] font-semibold">{{ displayPlayerName(player.name) }}</span>
    <FoulMarker v-if="showFouls && !isFoulCoachId(player.id)" :count="foulCount" />
    <slot />
  </button>
  <button
    v-else
    type="button"
    class="player-choice picker-player flex min-h-11 min-w-0 flex-1 items-center gap-0 rounded-[6px] border border-line bg-white py-0 pr-1.5 pl-0 text-left text-[#55534d] hover:border-[#d9d5cd] hover:bg-[#fcfbf9] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-control dark:text-ink dark:hover:bg-hover [&.selected]:border-[#f0c4ae] [&.selected]:bg-[#fff8f4] dark:[&.selected]:border-[#9f6048] dark:[&.selected]:bg-[#422d28] dark:[&.selected]:text-[#ffe3d7]"
    :class="{ selected }"
    :aria-pressed="showPressed ? selected : undefined"
  >
    <span v-if="!noAssist" class="jersey-number grid h-auto w-[30px] flex-[0_0_30px] self-stretch place-items-center rounded-l-[5px] rounded-r-none bg-[#fff0e8] font-display text-xs font-bold text-[#c65a31] dark:bg-[#422d28] dark:text-[#ffad86]">{{ jersey }}</span>
    <span class="player-choice-name ml-1.5 min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-xs leading-[1.15] font-semibold">{{ noAssist ? t('picker.noAssist') : displayPlayerName(player.name) }}</span>
    <FoulMarker v-if="showFouls && !noAssist" :count="foulCount" />
    <slot />
  </button>
</template>
