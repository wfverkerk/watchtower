<script setup lang="ts">
import ScorerRoleDialog from '../features/schedule/ScorerRoleDialog.vue'
import ScheduleSide from '../features/schedule/ScheduleSide.vue'
import ScheduleGameCard from '../features/schedule/ScheduleGameCard.vue'
import FavoriteTeamEditor from '../features/schedule/FavoriteTeamEditor.vue'
import ScheduleDayList from '../features/schedule/ScheduleDayList.vue'
import AppButton from '../ui/AppButton.vue'
import AppCard from '../ui/AppCard.vue'
import AppNotice from '../ui/AppNotice.vue'
import StatusBadge from '../ui/StatusBadge.vue'
import { computed, onMounted, onUnmounted, ref, toRef } from 'vue'
import type { ScheduleGame } from '../domain/schedule'
import { useUpcomingGames } from '../composables/useUpcomingGames'
import { useLocale } from '../i18n/useLocale'
import type { SessionStatus } from '../services/sharedMatch'
import {
  activeServerScenario,
  serverScenarioDescription,
  serverScenarioNames,
  type ServerScenarioName,
} from '../services/serverScenario'
import { useScheduleSessionActions } from '../composables/useScheduleSessionActions'
import type { MatchSession } from '../services/sharedMatch'
import { loadScheduleTab, saveScheduleTab } from '../services/scheduleTab'
import { trackUsage } from '../services/usageAnalytics'
import type { ConnectionState } from '../composables/useSupabaseConnection'

export type OpenPracticeGame = {
  homeTeam: string
  awayTeam: string
  awayClub?: string | null
  homeScore: number
  awayScore: number
  startTime: string
}

const props = defineProps<{
  configured: boolean
  hasCurrentGame: boolean
  displayName: string
  profileInitial?: string
  connection?: ConnectionState
  connectionLabel?: string
  currentMatchId: string | null
  practiceGame?: OpenPracticeGame | null
  view?: 'upcoming' | 'history'
}>()
const emit = defineEmits<{
  resume: []
  join: [id: string, side: 'home' | 'away', game?: ScheduleGame]
  view: [id: string]
  statistics: [game: ScheduleGame, session: MatchSession]
  practice: []
  settings: []
}>()
const { t, locale } = useLocale()
const profileConnectionLabel = computed(() => props.connectionLabel ?? t('app.connectionChecking'))
// The game whose role is being chosen. Without a session nobody has started it yet; a viewer then opens the session without a scorer.
const zoebasClubName = 'Zoebas'
const serverScenario = activeServerScenario()
const canSimulateServer = import.meta.env.DEV
const storedTab = loadScheduleTab()
const testMode = ref(canSimulateServer && (serverScenario !== null || storedTab === 'test'))
const filterMenuOpen = ref(false)
const filterRoot = ref<HTMLElement | null>(null)
trackUsage('screen_view', { screen: 'schedule' })
const {
  error,
  scheduleError,
  loading,
  now,
  lastRefresh,
  schedule,
  allSessions,
  mode,
  editing,
  draftFavorites,
  favoriteSections,
  showMine,
  openGames,
  upcomingDays,
  historyDays,
  allDraftSelected,
  sessionForGame,
  isCurrentGame,
  canPick,
  isLiveGame,
  isReadyGame,
  isExpandedDay,
  refresh,
  selectAll,
  selectMine,
  startEditing,
  cancelEditing,
  toggleDraft,
  pickAllTeams,
  clearTeams,
  saveMyTeams,
} = useUpcomingGames({
  configured: toRef(props, 'configured'),
  hasCurrentGame: toRef(props, 'hasCurrentGame'),
  currentMatchId: toRef(props, 'currentMatchId'),
  testMode,
  initialMode: storedTab === 'mine' || storedTab === 'all' ? storedTab : undefined,
})
const { roleGame, roleBusy, checking, roleLocationRequired, trackedSide, tapGame, chooseViewer, chooseScorer } =
  useScheduleSessionActions({
    displayName: toRef(props, 'displayName'),
    hasCurrentGame: toRef(props, 'hasCurrentGame'),
    error,
    t,
    emit,
    sessionForGame,
    isCurrentGame,
    refresh,
  })
function showRealGames(mode: 'mine' | 'all') {
  filterMenuOpen.value = false
  saveScheduleTab(mode)
  if (serverScenario) {
    const url = new URL(window.location.href)
    url.searchParams.delete('serverScenario')
    window.location.assign(url)
    return
  }
  testMode.value = false
  if (mode === 'mine') selectMine()
  else selectAll()
}

function showTestGames() {
  if (!canSimulateServer) return
  filterMenuOpen.value = false
  saveScheduleTab('test')
  testMode.value = true
}

const activeFilterLabel = computed(() => {
  if (testMode.value) return t('sessions.testGames')
  return t(mode.value === 'mine' ? 'sessions.myTeams' : 'sessions.allTeams')
})

function closeFilterMenu(event: PointerEvent) {
  if (!filterRoot.value?.contains(event.target as Node)) filterMenuOpen.value = false
}

function handleFilterMenuKey(event: KeyboardEvent) {
  if (event.key === 'Escape') filterMenuOpen.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', closeFilterMenu)
  document.addEventListener('keydown', handleFilterMenuKey)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', closeFilterMenu)
  document.removeEventListener('keydown', handleFilterMenuKey)
})

function statusLabel(status: SessionStatus) {
  return t(`sessions.status.${status}`)
}

function formatDay(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

function selectServerScenario(name: ServerScenarioName | '') {
  const url = new URL(window.location.href)
  if (name) url.searchParams.set('serverScenario', name)
  else url.searchParams.delete('serverScenario')
  window.location.assign(url)
}

function openMatchStatistics(game: ScheduleGame) {
  const session = sessionForGame(game)
  if (session) emit('statistics', game, session)
}

function loggingStartedLabel(game: ScheduleGame) {
  const timestamp = sessionForGame(game)?.loggingStartedAt
  if (!timestamp) return undefined
  return t('sessions.loggingStarted', {
    date: new Date(timestamp).toLocaleString(locale.value, { dateStyle: 'long', timeStyle: 'medium' }),
  })
}
</script>

<template>
  <section class="sessions-page grid gap-4 pb-8">
    <div class="schedule-toolbar">
      <button
        class="share-match-button grid size-8 shrink-0 basis-8 place-items-center rounded-full border border-line bg-panel p-0 text-ink hover:bg-page"
        type="button"
        :aria-label="t('sessions.practiceMenu')"
        :title="t('sessions.practiceMenu')"
        data-usage-screen="schedule"
        data-usage-action="practice_menu"
        @click="emit('practice')"
      >
        <svg class="size-4 fill-none stroke-current" stroke-width="1.7" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 4h6v3H9zM7 5.5H5v15h14v-15h-2M12 10.5v6M9 13.5h6" />
        </svg>
      </button>
      <div ref="filterRoot" class="landing-toggle schedule-filter">
        <button
          type="button"
          class="schedule-filter-trigger"
          :aria-expanded="filterMenuOpen"
          aria-haspopup="menu"
          :aria-label="activeFilterLabel"
          @click="filterMenuOpen = !filterMenuOpen"
        >
          <span>{{ activeFilterLabel }}</span>
          <svg
            class="schedule-filter-chevron"
            :class="{ 'is-open': filterMenuOpen }"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
        </button>
        <div v-show="filterMenuOpen" class="schedule-filter-menu" role="menu" :aria-label="t('sessions.myTeams')">
          <button
            type="button"
            role="menuitemradio"
            class="schedule-filter-option"
            :class="{ 'is-active': !testMode && mode === 'mine' }"
            :data-selected="!testMode && mode === 'mine'"
            :aria-checked="!testMode && mode === 'mine'"
            :aria-pressed="!testMode && mode === 'mine'"
            data-usage-screen="schedule"
            data-usage-action="schedule_tab_mine"
            @click="showRealGames('mine')"
          >
            <span>{{ t('sessions.myTeams') }}</span><span class="schedule-filter-check" aria-hidden="true"
              ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
            ></span>
          </button>
          <button
            type="button"
            role="menuitemradio"
            class="schedule-filter-option"
            :class="{ 'is-active': !testMode && mode === 'all' }"
            :data-selected="!testMode && mode === 'all'"
            :aria-checked="!testMode && mode === 'all'"
            :aria-pressed="!testMode && mode === 'all'"
            data-usage-screen="schedule"
            data-usage-action="schedule_tab_all"
            @click="showRealGames('all')"
          >
            <span>{{ t('sessions.allTeams') }}</span><span class="schedule-filter-check" aria-hidden="true"
              ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
            ></span>
          </button>
          <button
            v-if="canSimulateServer"
            type="button"
            role="menuitemradio"
            class="schedule-filter-option"
            :class="{ 'is-active': testMode }"
            :data-selected="testMode"
            :aria-checked="testMode"
            :aria-pressed="testMode"
            data-usage-screen="schedule"
            data-usage-action="schedule_tab_test"
            @click="showTestGames"
          >
            <span>{{ t('sessions.testGames') }}</span><span class="schedule-filter-check" aria-hidden="true"
              ><svg viewBox="0 0 16 16"><path d="m3 8 3 3 7-7" /></svg
            ></span>
          </button>
        </div>
      </div>
      <button
        class="avatar relative grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-[#ffe3d7] text-xs font-bold text-[#795f45] max-xs:size-7 max-xs:shrink-0 max-xs:basis-7"
        type="button"
        :aria-label="`${t('app.profile')}. ${profileConnectionLabel}`"
        :title="`${t('app.profile')} · ${profileConnectionLabel}`"
        @click="emit('settings')"
      >
        {{ profileInitial || '?' }}
        <span
          class="profile-connection-dot absolute -right-px -top-px size-2 rounded-full bg-[#aaa89f]"
          :class="connection === 'online' ? '!bg-[#3a9d4a]' : connection === 'offline' ? '!bg-[#c65a51]' : ''"
          aria-hidden="true"
        ></span>
      </button>
    </div>
    <AppNotice v-if="!configured" tone="error">{{ t('sync.notConfigured') }}</AppNotice>
    <AppNotice v-if="error" tone="error" role="alert">{{ t('sessions.loadError') }}: {{ error }}</AppNotice>
    <p v-if="checking" class="statistics-hint" role="status">{{ t('roles.checking') }}</p>
    <AppNotice v-if="scheduleError" tone="error" role="alert"
      >{{ t('sessions.scheduleError') }}: {{ scheduleError }}</AppNotice
    >
    <AppNotice v-if="testMode && serverScenario" tone="info" role="status">
      {{ t('diagnostics.simulatedServer') }}: {{ serverScenarioDescription(serverScenario) }}
    </AppNotice>
    <FavoriteTeamEditor
      v-if="editing"
      :title="t('sessions.pickMyTeams')"
      :sections="favoriteSections"
      :selected="draftFavorites"
      :all-selected="allDraftSelected"
      :select-all-label="t('sessions.selectAllTeams')"
      :deselect-all-label="t('sessions.deselectAllTeams')"
      :save-label="t('sessions.saveMyTeams')"
      :cancel-label="t('sessions.cancelPick')"
      @select="toggleDraft"
      @select-all="pickAllTeams"
      @deselect-all="clearTeams"
      @save="saveMyTeams"
      @cancel="cancelEditing"
    />
    <template v-if="!editing">
      <details v-if="testMode && canSimulateServer" class="server-diagnostics panel p-3 text-xs">
        <summary class="cursor-pointer font-bold">{{ t('diagnostics.title') }}</summary>
        <dl class="mt-3 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
          <dt>{{ t('diagnostics.source') }}</dt>
          <dd>{{ serverScenario ? serverScenarioDescription(serverScenario) : t('diagnostics.liveServer') }}</dd>
          <dt>{{ t('diagnostics.scheduleCount') }}</dt>
          <dd>{{ schedule.length }}</dd>
          <dt>{{ t('diagnostics.sessionCount') }}</dt>
          <dd>{{ allSessions.length }}</dd>
          <dt>{{ t('diagnostics.openCount') }}</dt>
          <dd>{{ openGames.length }}</dd>
          <dt>{{ t('diagnostics.currentTime') }}</dt>
          <dd>{{ new Date(now).toLocaleString() }}</dd>
          <dt>{{ t('diagnostics.lastRefresh') }}</dt>
          <dd>{{ lastRefresh ? new Date(lastRefresh).toLocaleString() : t('diagnostics.notYet') }}</dd>
          <dt>{{ t('diagnostics.loading') }}</dt>
          <dd>{{ loading ? t('diagnostics.yes') : t('diagnostics.no') }}</dd>
        </dl>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <AppButton :disabled="loading" @click="refresh">{{ t('sessions.refresh') }}</AppButton>
          <label v-if="canSimulateServer" class="match-sync-field"
            >{{ t('diagnostics.simulate') }}
            <select
              :value="serverScenario ?? ''"
              @change="selectServerScenario(($event.target as HTMLSelectElement).value as ServerScenarioName | '')"
            >
              <option value="">{{ t('diagnostics.realServer') }}</option>
              <option v-for="name in serverScenarioNames" :key="name" :value="name">
                {{ name }} · {{ serverScenarioDescription(name) }}
              </option>
            </select>
          </label>
        </div>
      </details>
      <AppCard
        v-if="view !== 'history' && (testMode || (!serverScenario && !testMode))"
        class="schedule-list-card schedule-open-games"
      >
        <p v-if="!openGames.length && !practiceGame" class="statistics-hint">{{ t('sessions.openEmpty') }}</p>
        <div v-if="!openGames.length && !practiceGame" class="session-actions flex flex-wrap gap-2">
          <AppButton variant="primary" :disabled="hasCurrentGame" @click="emit('practice')">{{
            t('sessions.practiceStart')
          }}</AppButton>
        </div>
        <article
          v-if="practiceGame"
          class="session-row schedule-game is-live practice-open-game relative grid gap-1.5 border-t border-line py-3.5"
        >
          <button
            type="button"
            class="schedule-open-trigger grid w-full cursor-pointer gap-1.5 border-0 bg-transparent p-0 text-left text-inherit after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
            @click="emit('resume')"
          >
            <span
              class="schedule-match grid grid-cols-[minmax(0,1fr)_minmax(0,10rem)_minmax(0,1fr)] items-center gap-3"
            >
              <ScheduleSide :team="practiceGame.homeTeam" :club="zoebasClubName" />
              <span
                class="schedule-center grid min-w-0 items-center justify-items-center gap-1 self-center text-center break-anywhere"
              >
                <span class="schedule-venue text-[0.9em] opacity-75">{{ t('sessions.practiceBadge') }}</span>
                <span
                  class="schedule-score is-live inline-flex animate-[live-score-pulse_1.6s_ease-in-out_infinite] flex-col items-center rounded-xl bg-[#e5484d] px-3.5 py-1 text-[2em] leading-[1.2] text-white motion-reduce:animate-none"
                >
                  <span>{{ practiceGame.homeScore }} – {{ practiceGame.awayScore }}</span>
                  <span class="live-score-label text-[0.4em] font-bold tracking-[0.08em] uppercase">{{
                    statusLabel('live')
                  }}</span>
                </span>
                <time class="schedule-time is-small text-[0.9em] leading-normal">{{ practiceGame.startTime }}</time>
              </span>
              <ScheduleSide :team="practiceGame.awayTeam" :club="practiceGame.awayClub" />
            </span>
          </button>
        </article>
        <ScheduleGameCard
          v-for="game in openGames"
          :key="game.id"
          :game="{
            ...game,
            homeScore: sessionForGame(game)?.homeScore ?? game.homeScore,
            awayScore: sessionForGame(game)?.awayScore ?? game.awayScore,
          }"
          :live="isLiveGame(game)"
          :live-label="statusLabel('live')"
          :time-title="loggingStartedLabel(game)"
          clickable
          :disabled="!canPick(game)"
          @select="tapGame(game)"
        >
          <StatusBadge v-if="isReadyGame(game)" status="ready">{{ t('sessions.status.ready') }}</StatusBadge>
          <StatusBadge v-else-if="sessionForGame(game) && !isLiveGame(game)" :status="sessionForGame(game)!.status">{{
            statusLabel(sessionForGame(game)!.status)
          }}</StatusBadge>
        </ScheduleGameCard>
      </AppCard>
      <ScheduleDayList
        v-if="view !== 'history' && (!serverScenario || testMode)"
        :title="t('sessions.upcomingTitle')"
        :days="upcomingDays"
        :empty="t('sessions.upcomingEmpty')"
        :format-day="formatDay"
        :expanded="isExpandedDay"
      >
        <template #game="{ game }">
          <ScheduleGameCard :game="game" mode="upcoming" />
        </template>
      </ScheduleDayList>
      <ScheduleDayList
        v-if="view !== 'upcoming'"
        :title="t('sessions.historyTitle')"
        :days="historyDays"
        :empty="t('sessions.historyEmpty')"
        :format-day="formatDay"
        :expanded="(_date, index) => index < 2"
      >
        <template #game="{ game }">
          <ScheduleGameCard :game="game" mode="history" :time-title="loggingStartedLabel(game)">
            <button
              v-if="sessionForGame(game)?.status === 'final'"
              type="button"
              class="stats-label has-stats justify-self-start rounded-full border-0 bg-[#d5e8d4] px-2.5 py-0.5 text-xs font-bold text-[#1f5a1a]"
              data-usage-screen="schedule"
              data-usage-action="match_statistics_open"
              @click="openMatchStatistics(game)"
            >
              {{ t('sessions.watchtowerVersion') }}
            </button>
            <span
              v-else
              class="stats-label justify-self-start rounded-full px-2.5 py-0.5 text-xs font-bold"
              :class="game.hasStats ? 'has-stats bg-[#d5e8d4] text-[#1f5a1a]' : 'no-stats bg-line text-inherit'"
              >{{ game.hasStats ? t('sessions.withStats') : t('sessions.withoutStats') }}</span
            >
          </ScheduleGameCard>
        </template>
      </ScheduleDayList>
    </template>
    <div v-if="!editing && showMine" class="session-actions my-teams-change mt-4 flex flex-wrap gap-2">
      <AppButton @click="startEditing">{{ t('sessions.changeMyTeams') }}</AppButton>
    </div>
    <ScorerRoleDialog
      v-if="roleGame"
      :home-name="roleGame.game.homeTeam"
      :away-name="roleGame.game.awayTeam"
      :home-club="roleGame.game.homeClub"
      :away-club="roleGame.game.awayClub"
      :home-logo-url="roleGame.game.homeLogoUrl"
      :away-logo-url="roleGame.game.awayLogoUrl"
      :tracked-side="trackedSide(roleGame.game)"
      :busy="roleBusy"
      :location-required="roleLocationRequired"
      @view="chooseViewer"
      @scorer="chooseScorer"
      @cancel="roleGame = null"
    />
  </section>
</template>
