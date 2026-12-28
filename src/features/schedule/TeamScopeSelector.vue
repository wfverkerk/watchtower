<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import FavoriteTeamEditor from './FavoriteTeamEditor.vue'
import { groupTeams, isTestScheduleGame, type TeamGroup } from '../../domain/schedule'
import { useFavoriteTeams } from '../../composables/useFavoriteTeams'
import { useTeamScope, type TeamScope } from '../../composables/useTeamScope'
import { useLocale } from '../../i18n/useLocale'
import { reportError } from '../../services/logger'
import { loadSchedule } from '../../services/zoebasSchedule'

type FavoriteSection = { group: TeamGroup; teams: { key: string; label: string }[] }

const props = defineProps<{
  allowTestGames?: boolean
  testGamesActive?: boolean
  favoriteSections?: FavoriteSection[]
}>()
const emit = defineEmits<{ 'select-test': []; 'select-scope': [scope: TeamScope] }>()
const { t } = useLocale()
const { favorites, setFavorites } = useFavoriteTeams()
const { scope, selectedTeamName, selectScope } = useTeamScope()
const menuOpen = ref(false)
const editing = ref(false)
const draftFavorites = ref<string[]>([])
const sections = ref<FavoriteSection[]>([])
const root = ref<HTMLElement | null>(null)

const activeLabel = computed(() => {
  if (props.testGamesActive) return t('sessions.testGames')
  if (scope.value === 'all') return t('sessions.allTeams')
  if (scope.value === 'mine') {
    if (favorites.value.length === 1) return favorites.value[0]!
    return favorites.value.length > 1 ? t('sessions.myTeams') : t('sessions.allTeams')
  }
  return selectedTeamName.value ?? t('sessions.allTeams')
})
const allDraftSelected = computed(
  () =>
    sections.value.flatMap((section) => section.teams).length > 0 &&
    sections.value.flatMap((section) => section.teams).every((team) => draftFavorites.value.includes(team.key)),
)

async function openEditor() {
  menuOpen.value = false
  if (props.favoriteSections) {
    sections.value = props.favoriteSections
    draftFavorites.value = [...favorites.value]
    editing.value = true
    return
  }
  try {
    const schedule = await loadSchedule()
    const testTeamNames = new Set(schedule.filter(isTestScheduleGame).flatMap((game) => [game.homeTeam, game.awayTeam]))
    const zoebasTeamNames = [
      ...new Set(
        schedule
          .flatMap((game) => [
            game.homeClub === 'Zoebas' ? game.homeTeam : null,
            game.awayClub === 'Zoebas' ? game.awayTeam : null,
          ])
          .filter((name): name is string => name !== null && !testTeamNames.has(name)),
      ),
    ].sort((left, right) => left.localeCompare(right))
    sections.value = groupTeams(zoebasTeamNames, testTeamNames).map((section) => ({
      group: section.group,
      teams: section.teams.map((name) => ({ key: name, label: name })),
    }))
    draftFavorites.value = [...favorites.value]
    editing.value = true
  } catch (reason) {
    reportError('Failed to load teams for the favorite team editor.', reason)
  }
}

function chooseScope(value: TeamScope) {
  menuOpen.value = false
  if (value === 'mine' && !favorites.value.length) {
    selectScope('mine')
    void openEditor()
    return
  }
  selectScope(value)
  emit('select-scope', value)
}

function selectTestGames() {
  menuOpen.value = false
  emit('select-test')
}

function saveFavorites() {
  setFavorites(draftFavorites.value)
  if (selectedTeamName.value && !favorites.value.includes(selectedTeamName.value)) {
    selectScope(favorites.value.length === 1 ? `team:${favorites.value[0]}` : favorites.value.length ? 'mine' : 'all')
  } else if (scope.value === 'mine') {
    selectScope(favorites.value.length === 1 ? `team:${favorites.value[0]}` : favorites.value.length ? 'mine' : 'all')
  }
  editing.value = false
}

function isTeamActive(team: string) {
  return (
    !props.testGamesActive &&
    (scope.value === `team:${team}` ||
      (scope.value === 'mine' && favorites.value.length === 1 && favorites.value[0] === team))
  )
}

function cancelEditor() {
  editing.value = false
  if (scope.value === 'mine' && !favorites.value.length) selectScope('all')
}

function closeMenu(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) menuOpen.value = false
}

function handleKey(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', closeMenu)
  document.addEventListener('keydown', handleKey)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', closeMenu)
  document.removeEventListener('keydown', handleKey)
})
</script>

<template>
  <div ref="root" class="landing-toggle schedule-filter">
    <button
      type="button"
      class="schedule-filter-trigger"
      :class="{ 'is-active': testGamesActive }"
      :aria-expanded="menuOpen"
      aria-haspopup="menu"
      :aria-label="activeLabel"
      @click="menuOpen = !menuOpen"
    >
      <span>{{ activeLabel }}</span>
      <svg class="schedule-filter-chevron" :class="{ 'is-open': menuOpen }" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>
    <div v-show="menuOpen" class="schedule-filter-menu" role="menu" :aria-label="t('sessions.myTeams')">
      <button
        v-for="team in favorites"
        :key="team"
        type="button"
        role="menuitemradio"
        class="schedule-filter-option"
        :class="{ 'is-active': isTeamActive(team) }"
        :aria-checked="isTeamActive(team)"
        :aria-pressed="isTeamActive(team)"
        @click="chooseScope(`team:${team}`)"
      >
        <span>{{ team }}</span>
        <span class="schedule-filter-check" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
        ></span>
      </button>
      <button
        v-if="favorites.length > 1"
        type="button"
        role="menuitemradio"
        class="schedule-filter-option"
        :class="{ 'is-active': scope === 'mine' && !testGamesActive }"
        :aria-checked="scope === 'mine' && !testGamesActive"
        :aria-pressed="scope === 'mine' && !testGamesActive"
        @click="chooseScope('mine')"
      >
        <span>{{ t('sessions.myTeams') }}</span>
        <span class="schedule-filter-check" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
        ></span>
      </button>
      <button
        v-if="allowTestGames"
        type="button"
        role="menuitemradio"
        class="schedule-filter-option"
        :class="{ 'is-active': testGamesActive }"
        :aria-checked="testGamesActive"
        :aria-pressed="testGamesActive"
        @click="selectTestGames"
      >
        <span>{{ t('sessions.testGames') }}</span>
        <span class="schedule-filter-check" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
        ></span>
      </button>
      <button
        type="button"
        role="menuitemradio"
        class="schedule-filter-option"
        :class="{ 'is-active': scope === 'all' && !testGamesActive }"
        :aria-checked="scope === 'all' && !testGamesActive"
        :aria-pressed="scope === 'all' && !testGamesActive"
        @click="chooseScope('all')"
      >
        <span>{{ t('sessions.allTeams') }}</span>
        <span class="schedule-filter-check" aria-hidden="true"
          ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
        ></span>
      </button>
      <button type="button" class="schedule-filter-manage" @click="openEditor">
        {{ t('sessions.changeMyTeams') }}
      </button>
    </div>
  </div>
  <FavoriteTeamEditor
    v-if="editing"
    :title="t('sessions.pickMyTeams')"
    :sections="sections"
    :selected="draftFavorites"
    :all-selected="allDraftSelected"
    :select-all-label="t('sessions.selectAllTeams')"
    :deselect-all-label="t('sessions.deselectAllTeams')"
    :save-label="t('sessions.saveMyTeams')"
    :cancel-label="t('sessions.cancelPick')"
    @select="
      draftFavorites = draftFavorites.includes($event)
        ? draftFavorites.filter((name) => name !== $event)
        : [...draftFavorites, $event]
    "
    @select-all="draftFavorites = sections.flatMap((section) => section.teams.map((team) => team.key))"
    @deselect-all="draftFavorites = []"
    @save="saveFavorites"
    @cancel="cancelEditor"
  />
</template>
