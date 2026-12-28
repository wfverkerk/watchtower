<script setup lang="ts">
import AppIconButton from './AppIconButton.vue'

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
      <AppIconButton
        v-if="closeLabel"
        class="match-dialog-close !size-8 bg-panel text-xl leading-none"
        :disabled="closeDisabled"
        :aria-label="closeLabel"
        @click="emit('close')"
      >
        ×
      </AppIconButton>
    </slot>
  </header>
</template>
