<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'info' | 'error'
  }>(),
  {
    tone: 'info',
  },
)
</script>

<template>
  <p
    :class="
      tone === 'error'
        ? 'mt-3 rounded-md border border-[#684536] bg-[#33251f] px-3 py-2 text-xs text-[#ffb18d]'
        : 'text-xs leading-[1.5] text-muted'
    "
  >
    <slot />
  </p>
</template>
