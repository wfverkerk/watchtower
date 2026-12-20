<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'default' | 'scoring' | 'missed' | 'incident' | 'assist' | 'opponent'
    primary: string
    caption?: string
  }>(),
  {
    variant: 'default',
    caption: '',
  },
)
</script>

<template>
  <button
    type="button"
    data-mark=""
    class="action-card ui-action-base"
    :class="{
      'ui-action-default': variant === 'default',
      'scoring ui-action-scoring': variant === 'scoring',
      'opponent-scoring ui-action-opponent': variant === 'opponent',
      'missed-shot ui-action-missed': variant === 'missed',
      'incident-action ui-action-incident': variant === 'incident',
      'assist-action ui-action-assist': variant === 'assist',
    }"
  >
    <span
      class="action-icon font-display text-sm font-bold"
      :class="variant === 'default' || variant === 'missed' ? 'text-white' : 'text-[var(--page)]'"
      >{{ primary }}</span
    >
    <span v-if="caption" class="action-caption">{{ caption }}</span>
  </button>
</template>
