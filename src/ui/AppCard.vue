<script setup lang="ts">
withDefaults(
  defineProps<{
    tag?: string
    title?: string
  }>(),
  {
    tag: 'section',
    title: '',
  },
)
</script>

<template>
  <component :is="tag" class="rounded-xl border border-line bg-panel p-5 max-sm:p-4">
    <h2 v-if="title" class="text-xl">{{ title }}</h2>
    <slot />
  </component>
</template>
