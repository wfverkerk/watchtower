<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'danger'
  }>(),
  {
    variant: 'secondary',
  },
)
</script>

<template>
  <button
    type="button"
    class="min-h-10 cursor-pointer rounded-lg border px-3 py-2 text-xs font-bold transition-[background-color,border-color,color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50 not-disabled:active:brightness-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#f26a3655] motion-reduce:transition-none"
    :class="
      variant === 'primary'
        ? 'match-sync-primary border-orange bg-orange text-white not-disabled:hover:border-[#d95726] not-disabled:hover:bg-[#d95726]'
        : variant === 'danger'
          ? 'app-button-danger border-[#c65a51] bg-[#c65a51] text-white not-disabled:hover:border-[#ae4942] not-disabled:hover:bg-[#ae4942]'
          : 'match-sync-secondary border-line bg-control text-ink not-disabled:hover:border-[#bdb9b0] not-disabled:hover:bg-hover'
    "
  >
    <slot />
  </button>
</template>
