<script setup lang="ts">
defineProps<{ title: string; eyebrow?: string; titleId?: string; closeLabel?: string; closeDisabled?: boolean }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <header class="match-dialog-header flex items-start justify-between gap-4">
    <div>
      <p v-if="eyebrow" class="eyebrow mb-1">{{ eyebrow }}</p>
      <h2 :id="titleId" class="m-0 text-xl">{{ title }}</h2>
    </div>
    <slot>
      <button
        v-if="closeLabel"
        class="match-dialog-close size-8 rounded-lg border border-line bg-panel text-xl leading-none text-muted disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        :disabled="closeDisabled"
        :aria-label="closeLabel"
        @click="emit('close')"
      >
        ×
      </button>
    </slot>
  </header>
</template>
