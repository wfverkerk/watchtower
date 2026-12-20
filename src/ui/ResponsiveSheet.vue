<script setup lang="ts">
import BaseDialog from './BaseDialog.vue'
import DialogHeader from './DialogHeader.vue'

withDefaults(
  defineProps<{
    title: string
    eyebrow?: string
    closeLabel?: string
    closeDisabled?: boolean
    closeOnBackdrop?: boolean
    closeOnEscape?: boolean
  }>(),
  {
    eyebrow: '',
    closeLabel: '',
    closeDisabled: false,
    closeOnBackdrop: true,
    closeOnEscape: true,
  },
)

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <BaseDialog
    variant="standard"
    size="wide"
    backdrop-class="responsive-sheet-backdrop"
    dialog-class="responsive-sheet-dialog"
    :label="title"
    :close-on-backdrop="closeOnBackdrop"
    :close-on-escape="closeOnEscape"
    @close="emit('close')"
  >
    <div class="responsive-sheet">
      <DialogHeader
        class="responsive-sheet-header"
        :title="title"
        :eyebrow="eyebrow"
        :close-label="closeLabel"
        :close-disabled="closeDisabled"
        @close="emit('close')"
      />
      <div class="responsive-sheet-body">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="responsive-sheet-footer">
        <slot name="footer" />
      </footer>
    </div>
  </BaseDialog>
</template>
