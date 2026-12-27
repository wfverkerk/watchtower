<script setup lang="ts">
defineProps<{
  items: { key: string; value: number; label: string }[]
}>()
</script>

<template>
  <div class="statistics-metrics grid grid-cols-[repeat(auto-fit,minmax(75px,1fr))] gap-2">
    <div v-for="item in items" :key="item.key" class="grid gap-0.5 rounded-lg bg-page p-2.5">
      <strong class="text-xl">{{ item.value }}</strong>
      <span class="text-xs text-muted">{{ item.label }}</span>
    </div>
  </div>
</template>
