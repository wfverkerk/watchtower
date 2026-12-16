<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'default' | 'scoring' | 'missed' | 'opponent'
  icon: string
}>(), {
  variant: 'default',
})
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
    }"
  >
    <span class="action-icon font-display text-[15px] font-bold" :class="variant === 'default' ? 'text-[#77756f] dark:text-muted' : 'text-white'">{{ icon }}</span>
    <slot />
  </button>
</template>
