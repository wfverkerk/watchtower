<script lang="ts">
let activeSheetCount = 0
let originalBodyOverflow = ''
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import BaseDialog from './BaseDialog.vue'
import DialogHeader from './DialogHeader.vue'

withDefaults(defineProps<{
  title: string
  closeLabel?: string
  closeOnBackdrop?: boolean
  closeOnEscape?: boolean
}>(), {
  closeLabel: '',
  closeOnBackdrop: true,
  closeOnEscape: true,
})

const emit = defineEmits<{ close: [] }>()

onMounted(() => {
  if (activeSheetCount === 0) originalBodyOverflow = document.body.style.overflow
  activeSheetCount += 1
  document.body.style.overflow = 'hidden'
})

onBeforeUnmount(() => {
  activeSheetCount = Math.max(0, activeSheetCount - 1)
  if (activeSheetCount === 0) document.body.style.overflow = originalBodyOverflow
})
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
        :close-label="closeLabel"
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
