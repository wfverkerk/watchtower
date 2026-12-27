<script setup lang="ts">
withDefaults(
  defineProps<{
    status?: string
  }>(),
  {
    status: 'neutral',
  },
)
</script>

<template>
  <span :data-status="status" class="ui-status-badge">
    <slot />
  </span>
</template>
