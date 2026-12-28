<script setup lang="ts">
withDefaults(
  defineProps<{
    type?: 'button' | 'submit' | 'reset'
    variant?: 'primary' | 'secondary' | 'scoring'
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
    class="icon-action grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg border p-0 transition-[background-color,border-color,color] disabled:cursor-not-allowed disabled:opacity-55 not-disabled:active:brightness-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#f26a3655] motion-reduce:transition-none"
    :class="
      variant === 'primary'
        ? 'border-orange bg-orange text-white not-disabled:hover:border-[#d95726] not-disabled:hover:bg-[#d95726]'
        : variant === 'scoring'
          ? 'scoring-icon-action border-[#6f627d] bg-[#34272f] text-ink-soft not-disabled:hover:border-[#f6ca83] not-disabled:hover:bg-hover not-disabled:hover:text-[#f6ca83]'
          : 'border-line bg-transparent text-muted not-disabled:hover:bg-hover not-disabled:hover:text-ink'
    "
  >
    <slot />
  </button>
</template>
