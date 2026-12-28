<script setup lang="ts">
withDefaults(
  defineProps<{
    type?: 'button' | 'submit' | 'reset'
    variant?: 'primary' | 'secondary'
  }>(),
  {
    type: 'button',
    variant: 'secondary',
  },
)
</script>

<template>
  <button
    :type="type"
    class="icon-action grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border p-0 disabled:cursor-not-allowed disabled:opacity-55"
    :class="
      variant === 'primary'
        ? 'border-orange bg-orange text-white'
        : 'border-line bg-transparent text-muted hover:text-ink'
    "
  >
    <slot />
  </button>
</template>
