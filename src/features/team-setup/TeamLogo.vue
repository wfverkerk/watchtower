<script setup lang="ts">
import { computed, ref } from 'vue'
import { useOpponentTeams } from '../../composables/useOpponentTeams'
import { findOpponentTeam, opponentLogoUrl, type OpponentTeam } from '../../services/opponentTeams'

const props = defineProps<{ name: string; teams?: OpponentTeam[]; placeholder?: boolean; preview?: boolean }>()
const { teams: sharedTeams } = useOpponentTeams()
const failedSource = ref<string | null>(null)
const previewPosition = ref<{ left: number; top: number } | null>(null)

const source = computed(() => {
  const team = findOpponentTeam(props.teams ?? sharedTeams.value, props.name)
  const localUrl = team ? opponentLogoUrl({ ...team, sourceLogoUrl: null }) : null
  const url = localUrl && localUrl !== failedSource.value ? localUrl : (team?.sourceLogoUrl ?? null)
  return url && url !== failedSource.value ? url : null
})

function showPreview(event: Event) {
  if (!props.preview || !source.value) return
  const target = event.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  const size = 144
  const gap = 10
  const left = rect.right + gap + size <= window.innerWidth ? rect.right + gap : Math.max(8, rect.left - size - gap)
  const top = Math.max(8, Math.min(window.innerHeight - size - 8, rect.top + rect.height / 2 - size / 2))
  previewPosition.value = { left, top }
}

function hidePreview() {
  previewPosition.value = null
}
</script>

<template>
  <template v-if="source">
    <span
      v-if="preview"
      class="relative inline-grid size-7 flex-none cursor-zoom-in place-items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
      tabindex="0"
      :aria-label="`Vergroot logo van ${name}`"
      @mouseenter="showPreview"
      @mouseleave="hidePreview"
      @focus="showPreview"
      @blur="hidePreview"
    >
      <img
        class="team-logo size-7 rounded object-contain"
        :src="source"
        alt=""
        loading="lazy"
        @error="failedSource = source"
      />
    </span>
    <img
      v-else
      class="team-logo size-7 flex-none rounded object-contain"
      :src="source"
      alt=""
      loading="lazy"
      @error="failedSource = source"
    />
    <Teleport v-if="previewPosition" to="body">
      <div
        class="pointer-events-none fixed z-[1000] grid size-36 place-items-center rounded-xl border border-line bg-panel p-2 shadow-[0_16px_48px_#0005]"
        :style="{ left: `${previewPosition.left}px`, top: `${previewPosition.top}px` }"
        role="tooltip"
      >
        <img class="max-h-full max-w-full object-contain" :src="source" :alt="`Logo van ${name}`" />
      </div>
    </Teleport>
  </template>
  <span
    v-else-if="placeholder"
    class="team-logo team-logo-empty size-7 flex-none rounded bg-page"
    aria-hidden="true"
  ></span>
</template>
