import { ref, type ComputedRef, type Ref } from 'vue'
import type { MatchTimelineEvent } from '../domain/matchTimeline'
import { lineupChanges } from '../domain/matchTimeline'
import { isYouthTeam, newPeriodClock, pauseClock, reconcileClock } from '../domain/gameClock'
import { startNextPeriod, type GameState, type Player } from '../domain/game'
import type { TeamProfile } from '../services/teamProfiles'

interface GameLineupClockOptions {
  game: GameState
  selectedTeamId: Ref<string>
  teamPlayers: Readonly<ComputedRef<Player[]>>
  onCourtPlayers: Readonly<ComputedRef<Player[]>>
  storageErrorKey: Ref<string>
  teamProfiles: Ref<TeamProfile[]>
  selectedTeamProfileIds: Ref<[string, string]>
  pendingScorerId: Ref<string>
  cancelPendingAction: () => void
}

export function useGameLineupClock({
  game,
  selectedTeamId,
  teamPlayers,
  onCourtPlayers,
  storageErrorKey,
  teamProfiles,
  selectedTeamProfileIds,
  pendingScorerId,
  cancelPendingAction,
}: GameLineupClockOptions) {
  const lineupEditorOpen = ref(false)
  const startingPeriod = ref(false)
  const draftCourtPlayerIds = ref<string[]>([])
  const editingSubstitutionId = ref<string | null>(null)
  const lineupErrorKey = ref('')
  const clockNow = ref(Date.now())

  function recordLineupChanges(selectedIds: string[], createdAt: number) {
    const changes = lineupChanges(teamPlayers.value, selectedIds)
    if (!changes.out.length && !changes.in.length) return
    const timeline = (game.timeline ??= [])
    timeline.push({
      id: crypto.randomUUID(),
      type: 'substitution',
      period: Math.max(1, game.period ?? 1),
      createdAt,
      ...changes,
    })
  }

  function recordPeriodEvent(type: 'period_start' | 'period_end', period: number, createdAt: number) {
    const timeline = (game.timeline ??= [])
    if (timeline.some((event) => event.type === type && event.period === period)) return
    timeline.push({ id: crypto.randomUUID(), type, period, createdAt })
  }

  function openLineupEditor() {
    selectedTeamId.value = game.teams[0].id
    startingPeriod.value = false
    editingSubstitutionId.value = null
    lineupErrorKey.value = ''
    draftCourtPlayerIds.value = onCourtPlayers.value.map((player) => player.id)
    lineupEditorOpen.value = true
  }

  function openSubstitutionEditor(event: MatchTimelineEvent) {
    if (event.type !== 'substitution') return
    const eventIndex = (game.timeline ?? []).findIndex((item) => item.id === event.id)
    if (eventIndex < 0) return

    const selectedIds = new Set(onCourtPlayers.value.map((player) => player.id))
    const timeline = game.timeline ?? []
    for (let index = timeline.length - 1; index > eventIndex; index--) {
      const item = timeline[index]
      if (item?.type !== 'substitution') continue
      item.in.forEach((player) => selectedIds.delete(player.id))
      item.out.forEach((player) => selectedIds.add(player.id))
    }

    selectedTeamId.value = game.teams[0].id
    startingPeriod.value = false
    editingSubstitutionId.value = event.id
    lineupErrorKey.value = ''
    draftCourtPlayerIds.value = teamPlayers.value
      .filter((player) => selectedIds.has(player.id))
      .map((player) => player.id)
    lineupEditorOpen.value = true
  }

  function beginPeriod() {
    if (storageErrorKey.value === 'errors.storageFull') return
    updateClock()
    selectedTeamId.value = game.teams[0].id
    startingPeriod.value = true
    lineupErrorKey.value = ''
    draftCourtPlayerIds.value = onCourtPlayers.value.map((player) => player.id)
    lineupEditorOpen.value = true
  }

  function toggleDraftCourtPlayer(playerId: string) {
    lineupErrorKey.value = ''
    if (draftCourtPlayerIds.value.includes(playerId)) {
      draftCourtPlayerIds.value = draftCourtPlayerIds.value.filter((id) => id !== playerId)
    } else if (draftCourtPlayerIds.value.length < 5) {
      draftCourtPlayerIds.value = [...draftCourtPlayerIds.value, playerId]
    }
  }

  function saveLineup() {
    if (draftCourtPlayerIds.value.length < 2 || draftCourtPlayerIds.value.length > 5) return
    if (editingSubstitutionId.value !== null) {
      const timeline = game.timeline ?? []
      const eventIndex = timeline.findIndex((item) => item.id === editingSubstitutionId.value)
      const event = timeline[eventIndex]
      if (!event || event.type !== 'substitution') return

      const lineupBeforeEvent = new Set(onCourtPlayers.value.map((player) => player.id))
      for (let index = timeline.length - 1; index >= eventIndex; index--) {
        const item = timeline[index]
        if (item?.type !== 'substitution') continue
        item.in.forEach((player) => lineupBeforeEvent.delete(player.id))
        item.out.forEach((player) => lineupBeforeEvent.add(player.id))
      }

      const playersBeforeEvent = teamPlayers.value.map((player) => ({
        ...player,
        isOnCourt: lineupBeforeEvent.has(player.id),
      }))
      const changes = lineupChanges(playersBeforeEvent, draftCourtPlayerIds.value)
      if (changes.out.length || changes.in.length) {
        event.out = changes.out
        event.in = changes.in
      } else {
        timeline.splice(eventIndex, 1)
      }

      const finalLineup = new Set(lineupBeforeEvent)
      for (let index = eventIndex; index < timeline.length; index++) {
        const item = timeline[index]
        if (item?.type !== 'substitution') continue
        item.out.forEach((player) => finalLineup.delete(player.id))
        item.in.forEach((player) => finalLineup.add(player.id))
      }
      teamPlayers.value.forEach((player) => {
        player.isOnCourt = finalLineup.has(player.id)
      })
      draftCourtPlayerIds.value = teamPlayers.value
        .filter((player) => finalLineup.has(player.id))
        .map((player) => player.id)
      editingSubstitutionId.value = null
    } else if (startingPeriod.value) {
      const previousPeriod = game.period ?? 1
      const previousPlayers = teamPlayers.value.map((player) => ({ ...player }))
      if (!startNextPeriod(game, draftCourtPlayerIds.value)) {
        lineupErrorKey.value = 'errors.invalidPeriodLineup'
        return
      }
      const now = Date.now()
      if (previousPeriod > 0) {
        recordPeriodEvent('period_end', previousPeriod, now)
        const changes = lineupChanges(previousPlayers, draftCourtPlayerIds.value)
        if (changes.out.length || changes.in.length) {
          const timeline = (game.timeline ??= [])
          timeline.push({
            id: crypto.randomUUID(),
            type: 'substitution',
            period: game.period ?? 1,
            createdAt: now,
            ...changes,
          })
        }
      }
      recordPeriodEvent('period_start', game.period ?? 1, now)
      game.clock = newPeriodClock(game.period ?? 1, game.youth ?? false)
      clockNow.value = Date.now()
      startingPeriod.value = false
    } else {
      if ((game.period ?? 0) > 0) recordLineupChanges(draftCourtPlayerIds.value, Date.now())
      for (const player of teamPlayers.value) {
        player.isOnCourt = draftCourtPlayerIds.value.includes(player.id)
      }
    }
    if (pendingScorerId.value && !draftCourtPlayerIds.value.includes(pendingScorerId.value)) {
      cancelPendingAction()
    }
    lineupEditorOpen.value = false
  }

  function cancelLineupEdit() {
    lineupEditorOpen.value = false
    startingPeriod.value = false
    editingSubstitutionId.value = null
    draftCourtPlayerIds.value = []
  }

  function initializeClock() {
    const period = Math.max(1, game.period ?? 1)
    if (game.youth === undefined) {
      const profile = teamProfiles.value.find(
        (item) =>
          item.id === selectedTeamProfileIds.value[0] &&
          item.name.trim().toLocaleLowerCase() === game.teams[0].name.trim().toLocaleLowerCase(),
      )
      game.youth = isYouthTeam(profile?.catalogTeamId ?? '') || isYouthTeam(game.teams[0].name)
    }
    game.actions = game.actions.map((action) =>
      action.type === 'foul' && action.period === undefined ? { ...action, period } : action,
    )
    if (!game.clock && game.period !== 0) game.clock = newPeriodClock(period, game.youth)
    updateClock()
  }

  function updateClock() {
    const now = Date.now()
    clockNow.value = now
    if (!game.clock) return
    const next = reconcileClock(game.clock, game.period ?? 1, game.youth ?? false, now)
    if (
      game.clock.phase === 'period' &&
      game.clock.deadline !== null &&
      game.clock.deadline <= now &&
      (game.period ?? 0) > 0
    ) {
      recordPeriodEvent('period_end', game.period ?? 1, game.clock.deadline)
    }
    if (next !== game.clock) game.clock = next
  }

  function pauseGameClock() {
    updateClock()
    if (game.clock) game.clock = pauseClock(game.clock, Date.now())
  }

  return {
    lineupEditorOpen,
    startingPeriod,
    draftCourtPlayerIds,
    editingSubstitutionId,
    lineupErrorKey,
    clockNow,
    openLineupEditor,
    openSubstitutionEditor,
    beginPeriod,
    toggleDraftCourtPlayer,
    recordLineupChanges,
    saveLineup,
    cancelLineupEdit,
    initializeClock,
    updateClock,
    pauseGameClock,
  }
}
