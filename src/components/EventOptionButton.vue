<script setup lang="ts">
withDefaults(defineProps<{
  selected?: boolean
  code?: string
  label: string
  special?: boolean
}>(), {
  selected: false,
  code: '',
  special: false,
})
</script>

<template>
  <button
    type="button"
    class="event-flow-player relative grid min-h-[84px] content-center justify-items-center gap-1 rounded-lg border border-line bg-panel px-1.5 py-2 text-center text-ink active:bg-[color-mix(in_srgb,var(--orange)_8%,var(--panel))] disabled:cursor-not-allowed disabled:opacity-50 [&.selected]:border-orange [&.selected]:bg-[color-mix(in_srgb,var(--orange)_12%,var(--panel))]"
    :class="{ selected, 'event-flow-special text-muted': special }"
  >
    <span v-if="code" class="event-flow-number font-display text-[26px] leading-none font-bold text-orange">{{ code }}</span>
    <span class="event-flow-name line-clamp-3 max-w-full break-anywhere text-sm leading-[1.2] font-semibold">{{ label }}</span>
    <slot />
  </button>
</template>
