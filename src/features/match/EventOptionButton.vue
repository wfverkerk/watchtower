<script setup lang="ts">
withDefaults(
  defineProps<{
    selected?: boolean
    code?: string
    label: string
    special?: boolean
  }>(),
  {
    selected: false,
    code: '',
    special: false,
  },
)
</script>

<template>
  <button
    type="button"
    class="event-flow-player ui-event-option"
    :class="{ 'event-flow-special text-muted': special }"
    :data-selected="selected"
  >
    <span v-if="code" class="event-flow-number font-display text-2xl leading-none font-bold text-orange">{{
      code
    }}</span>
    <span class="event-flow-name line-clamp-3 max-w-full break-anywhere text-sm leading-[1.2] font-semibold">{{
      label
    }}</span>
    <slot />
  </button>
</template>
