<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'default' | 'scoring' | 'missed' | 'opponent'
  icon: string
}>(), {
  variant: 'default',
})
</script>

<template>
  <button
    type="button"
    data-mark=""
    class="action-card relative flex min-h-[67px] flex-col items-center justify-center gap-[5px] overflow-hidden rounded-[7px] border text-[9px] transition-[border-color,background-color] duration-150 disabled:bg-[#faf9f7] disabled:text-[#b7b5af]"
    :class="{
      'border-[#eeece7] bg-white text-[#5f5d57] hover:border-[#d8d5ce] hover:bg-[#fcfbf9] dark:border-line dark:bg-control dark:text-ink dark:hover:bg-hover': variant === 'default',
      'scoring border-[#3e985b] bg-[#3e985b] text-white hover:border-[#347f4c] hover:bg-[#347f4c]': variant === 'scoring',
      'opponent-scoring border-[#426eaa] bg-[#426eaa] text-white hover:border-[#35598b] hover:bg-[#35598b]': variant === 'opponent',
      'missed-shot border-[#c96a63] bg-[#c96a63] text-white hover:border-[#b85b55] hover:bg-[#b85b55] after:pointer-events-none after:absolute after:inset-2 after:bg-[linear-gradient(to_bottom_right,transparent_calc(50%-0.5px),rgb(255_255_255/50%)_calc(50%-0.5px),rgb(255_255_255/50%)_calc(50%+0.5px),transparent_calc(50%+0.5px))] after:content-[attr(data-mark)]': variant === 'missed',
    }"
  >
    <span class="action-icon font-display text-[15px] font-bold" :class="variant === 'default' ? 'text-[#77756f] dark:text-muted' : 'text-white'">{{ icon }}</span>
    <slot />
  </button>
</template>
