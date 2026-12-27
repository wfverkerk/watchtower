<script lang="ts">
const dialogStack: { id: symbol; modal: boolean }[] = []
let activeModalCount = 0
let originalBodyOverflow = ''
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    backdropClass?: string
    dialogClass?: string
    variant?: 'standard' | 'player' | 'wizard' | 'page'
    size?: 'sm' | 'md' | 'lg' | 'wide'
    align?: 'center' | 'bottom'
    label?: string
    labelledby?: string
    modal?: boolean
    closeOnBackdrop?: boolean
    closeOnEscape?: boolean
  }>(),
  {
    backdropClass: '',
    dialogClass: '',
    variant: 'standard',
    size: 'md',
    align: 'center',
    label: '',
    labelledby: '',
    modal: true,
    closeOnBackdrop: false,
    closeOnEscape: true,
  },
)

const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLElement | null>(null)
const id = Symbol('dialog')
let previousFocus: HTMLElement | null = null

const backdropClasses = computed(() => [
  props.backdropClass,
  props.modal ? 'app-modal-backdrop' : '',
  props.variant === 'page'
    ? 'min-h-[calc(100dvh-4.625rem)] grid place-items-start justify-items-center py-7 max-sm:min-h-[calc(100dvh-3.875rem)] max-sm:py-3'
    : 'fixed inset-0 z-25 grid justify-items-center bg-[#24232366] p-[calc(1.125rem+env(safe-area-inset-top))_calc(1.125rem+env(safe-area-inset-right))_calc(1.125rem+env(safe-area-inset-bottom))_calc(1.125rem+env(safe-area-inset-left))]',
  props.variant === 'page' ? '' : props.align === 'bottom' ? 'items-end max-sm:items-end' : 'items-center',
  props.variant === 'player' ? 'player-picker-backdrop bg-[#08090dcc]' : '',
  props.variant === 'wizard'
    ? 'team-setup-backdrop max-sm:items-end max-sm:p-[calc(0.625rem+env(safe-area-inset-top))_calc(0.625rem+env(safe-area-inset-right))_calc(0.625rem+env(safe-area-inset-bottom))_calc(0.625rem+env(safe-area-inset-left))]'
    : '',
  props.variant === 'standard' ? 'match-dialog-backdrop z-20 bg-black/48' : '',
])

const dialogClasses = computed(() => [
  props.dialogClass,
  'panel outline-none',
  props.variant === 'player'
    ? 'player-picker w-full max-w-107.5 overflow-x-hidden overflow-y-auto rounded-xl p-5 shadow-[0_14px_50px_#24232330] max-sm:px-4 max-sm:pt-4 max-sm:pb-3.5'
    : props.variant === 'wizard'
      ? 'team-setup-dialog flex w-full max-w-140 flex-col overflow-hidden rounded-xl p-5 shadow-[0_14px_50px_#24232330] max-sm:rounded-t-[12px] max-sm:rounded-b-[10px] max-sm:px-4 max-sm:pt-4.5 max-sm:pb-3.5'
      : 'overflow-y-auto shadow-[0_18px_60px_rgb(0_0_0/20%)]',
  props.variant === 'standard' || props.variant === 'player'
    ? 'max-h-[calc(100dvh-2.25rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]'
    : 'max-h-[calc(100dvh-2.25rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-sm:max-h-[calc(100dvh-1.25rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))]',
  props.variant === 'standard' ? (props.size === 'lg' ? 'p-5' : 'p-5') : '',
  props.variant === 'page' ? 'p-7 max-sm:px-4 max-sm:pt-4.5 max-sm:pb-3.5' : '',
  {
    sm: 'w-full max-w-90',
    md: 'w-full max-w-102.5',
    lg: 'w-full max-w-130',
    wide: 'w-full max-w-190',
  }[props.size],
])

function isTopDialog() {
  const top = [...dialogStack].reverse().find((item) => item.modal) ?? dialogStack[dialogStack.length - 1]
  return top?.id === id
}

function focusableElements() {
  if (!dialog.value) return []
  return Array.from(
    dialog.value.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden',
  )
}

function handleKeydown(event: KeyboardEvent) {
  if (!isTopDialog()) return
  if (event.key === 'Escape' && props.closeOnEscape) {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  if (!props.modal || event.key !== 'Tab' || !dialog.value) return
  const elements = focusableElements()
  const first = elements[0]
  const last = elements[elements.length - 1]
  const active = document.activeElement
  if (!first || !last) {
    event.preventDefault()
    dialog.value.focus({ preventScroll: true })
  } else if (event.shiftKey && (active === first || !dialog.value.contains(active) || active === dialog.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || !dialog.value.contains(active))) {
    event.preventDefault()
    first.focus()
  }
}

function handleFocus(event: FocusEvent) {
  if (props.modal && isTopDialog() && dialog.value && !dialog.value.contains(event.target as Node)) {
    dialog.value.focus({ preventScroll: true })
  }
}

onMounted(() => {
  if (props.modal) {
    if (activeModalCount === 0) originalBodyOverflow = document.body.style.overflow
    activeModalCount += 1
    document.body.style.overflow = 'hidden'
  }
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  dialogStack.push({ id, modal: props.modal })
  window.addEventListener('keydown', handleKeydown, true)
  document.addEventListener('focusin', handleFocus, true)
  if (props.modal) {
    void nextTick(() => {
      if (isTopDialog()) dialog.value?.focus({ preventScroll: true })
    })
  }
})

onBeforeUnmount(() => {
  if (props.modal) {
    activeModalCount = Math.max(0, activeModalCount - 1)
    if (activeModalCount === 0) document.body.style.overflow = originalBodyOverflow
  }
  const wasTop = isTopDialog()
  const index = dialogStack.findIndex((item) => item.id === id)
  if (index !== -1) dialogStack.splice(index, 1)
  window.removeEventListener('keydown', handleKeydown, true)
  document.removeEventListener('focusin', handleFocus, true)
  if (props.modal && wasTop && previousFocus?.isConnected && !previousFocus.matches(':disabled')) {
    previousFocus.focus({ preventScroll: true })
  }
})
</script>

<template>
  <div :class="backdropClasses" @click.self="closeOnBackdrop && emit('close')">
    <section
      ref="dialog"
      :class="dialogClasses"
      :role="modal ? 'dialog' : 'region'"
      :aria-modal="modal ? true : undefined"
      :aria-label="label"
      :aria-labelledby="labelledby"
      :tabindex="modal ? -1 : undefined"
    >
      <slot />
    </section>
  </div>
</template>
