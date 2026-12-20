import { computed, ref, type ComputedRef, type Ref } from 'vue'
import {
  foulCoachId,
  getPlayerFouls,
  isReboundType,
  undoLastAction,
  updateActionPlayer,
  updateMissedShotPlay,
  updateScoringPlay,
  type FoulType,
  type GameAction,
  type GameState,
  type Player,
  type ShotLocation,
  type StatType,
  type TurnoverType,
} from '../domain/game'
import { getEventFlow } from '../domain/eventFlow'
import type { MatchLink } from '../services/matchEventLog'
import { trackUsage } from '../services/usageAnalytics'

type PendingAction = { type: StatType; value: number }

interface GameActionFlowOptions {
  game: GameState
  expertMode: Readonly<Ref<boolean>>
  selectedTeamId: Ref<string>
  storageErrorKey: Ref<string>
  matchLink: Readonly<Ref<MatchLink | null>>
  allTeamPeople: Readonly<ComputedRef<Player[]>>
  teamPeople: Readonly<ComputedRef<Player[]>>
  onCourtPlayers: Readonly<ComputedRef<Player[]>>
  coachLabel: Readonly<Ref<string>>
}

export function useGameActionFlow({
  game,
  expertMode,
  selectedTeamId,
  storageErrorKey,
  matchLink,
  allTeamPeople,
  teamPeople,
  onCourtPlayers,
  coachLabel,
}: GameActionFlowOptions) {
  const pendingAction = ref<PendingAction | null>(null)
  const pendingFlow = computed(() => (pendingAction.value ? getEventFlow(pendingAction.value, expertMode.value) : []))
  const pendingFlowIndex = ref(0)
  const pendingScorerId = ref('')
  const pendingAssistId = ref<string | 'none' | null>(null)
  const pendingReboundId = ref<string | 'opponent' | 'none' | null>(null)
  const pendingShotLocation = ref<ShotLocation | null>(null)
  const pendingFoulType = ref<FoulType | null>(null)
  const pendingTurnoverType = ref<TurnoverType>('turnover')
  const editingActionId = ref<string | null>(null)
  const scoreNotification = ref<{ id: number; teamId: string; value: 1 | 2 | 3 } | null>(null)
  let scoreNotificationId = 0

  const foulCoach = computed<Player>(() => ({
    id: foulCoachId(selectedTeamId.value),
    name: coachLabel.value,
    teamId: selectedTeamId.value,
    jerseyNumber: '',
    isOnCourt: false,
  }))
  const pickerPlayers = computed(() => {
    if (pendingAction.value?.type === 'foul') {
      return [...(editingActionId.value ? allTeamPeople.value : teamPeople.value), foulCoach.value]
    }
    return editingActionId.value ? allTeamPeople.value : onCourtPlayers.value
  })
  const playerFouls = computed(() => getPlayerFouls(game.actions))

  function cancelPendingAction(completed = false) {
    if (pendingAction.value) {
      const step = `${pendingAction.value.type}:${pendingFlow.value[pendingFlowIndex.value] ?? 'start'}`
      trackUsage(completed ? 'flow_completed' : 'flow_dropped', {
        flow: 'match_action',
        step,
        ...(completed ? { action: pendingAction.value.type } : {}),
      })
    }
    pendingAction.value = null
    pendingFlowIndex.value = 0
    pendingScorerId.value = ''
    pendingAssistId.value = null
    pendingReboundId.value = null
    pendingShotLocation.value = null
    pendingFoulType.value = null
    pendingTurnoverType.value = 'turnover'
    editingActionId.value = null
    selectedTeamId.value = game.teams[0].id
  }

  function addAction(type: StatType, value = 1) {
    if (storageErrorKey.value === 'errors.storageFull') return
    if (!game.gameStarted && !matchLink.value?.finished) return
    selectedTeamId.value = game.teams[0].id
    editingActionId.value = null
    pendingAction.value = { type, value }
    pendingFlowIndex.value = 0
    pendingScorerId.value = ''
    pendingAssistId.value = null
    pendingReboundId.value = null
    pendingShotLocation.value = null
    pendingFoulType.value = null
    pendingTurnoverType.value = 'turnover'
    trackUsage('flow_step', { flow: 'match_action', step: `${type}:start`, action: type })
  }

  function notifyScore(teamId: string, value: 1 | 2 | 3) {
    scoreNotification.value = { id: ++scoreNotificationId, teamId, value }
  }

  function addOpponentScore(value: 1 | 2 | 3) {
    if (storageErrorKey.value === 'errors.storageFull') return
    if (!game.gameStarted && !matchLink.value?.finished) return
    game.actions.push({
      id: crypto.randomUUID(),
      playerId: null,
      teamId: game.teams[1].id,
      type: 'score',
      value,
      createdAt: Date.now(),
      period: Math.max(1, game.period ?? 1),
    })
    notifyScore(game.teams[1].id, value)
  }

  function removeOpponentScore(action: GameAction) {
    if (storageErrorKey.value === 'errors.storageFull') return
    if (action.type !== 'score' || action.teamId !== game.teams[1].id || action.playerId !== null) return
    game.actions = game.actions.filter((item) => item.id !== action.id)
  }

  function advanceFlow() {
    const action = pendingAction.value
    if (action)
      trackUsage('flow_step', {
        flow: 'match_action',
        step: `${action.type}:${pendingFlow.value[pendingFlowIndex.value] ?? 'start'}`,
      })
    if (pendingFlowIndex.value < pendingFlow.value.length - 1) {
      pendingFlowIndex.value += 1
      return
    }
    commitPendingAction()
  }

  function goToFlowStep(index: number) {
    if (index >= 0 && index <= pendingFlowIndex.value) pendingFlowIndex.value = index
  }

  function selectPlayer(playerId: string) {
    if (!pendingAction.value || (!game.gameStarted && !matchLink.value?.finished)) return
    pendingScorerId.value = playerId
    if (pendingAssistId.value === playerId) pendingAssistId.value = null
    advanceFlow()
  }

  function selectAssist(playerId: string | 'none') {
    if (!pendingAction.value) return
    pendingAssistId.value = playerId
    advanceFlow()
  }

  function selectRebound(playerId: string | 'opponent' | 'none') {
    if (!pendingAction.value) return
    pendingReboundId.value = playerId
    advanceFlow()
  }

  function chooseFoulType(foulType: FoulType) {
    if (pendingAction.value?.type !== 'foul') return
    if (
      foulType === 'P' &&
      (playerFouls.value[pendingScorerId.value] ?? 0) >= 5 &&
      !(editingActionId.value && pendingFoulType.value === 'P')
    )
      return
    pendingFoulType.value = foulType
    advanceFlow()
  }

  function chooseTurnoverType(turnoverType: TurnoverType) {
    if (pendingAction.value?.type !== 'turnover') return
    pendingTurnoverType.value = turnoverType
    advanceFlow()
  }

  function commitPendingAction() {
    const action = pendingAction.value
    if (!action || !pendingScorerId.value || (!game.gameStarted && !matchLink.value?.finished)) return
    if (expertMode.value && action.type === 'foul' && !pendingFoulType.value) return
    if (action.type === 'score') commitScore(action)
    else if (action.type === 'missed_shot') commitMissedShot(action)
    else commitPlayerAction(action)
    cancelPendingAction(true)
  }

  function commitScore(action: PendingAction) {
    if (action.value === 1) {
      if (editingActionId.value) {
        game.actions = updateActionPlayer(game.actions, editingActionId.value, pendingScorerId.value)
        return
      }
      game.actions.push({
        id: crypto.randomUUID(),
        playerId: pendingScorerId.value,
        teamId: selectedTeamId.value,
        type: 'score',
        value: action.value,
        createdAt: Date.now(),
        period: Math.max(1, game.period ?? 1),
      })
      notifyScore(selectedTeamId.value, 1)
      return
    }
    const shotLocation = pendingShotLocation.value ?? undefined
    game.actions = updateScoringPlay(game.actions, {
      actionId: editingActionId.value ?? undefined,
      teamId: selectedTeamId.value,
      scorerId: pendingScorerId.value,
      value: action.value,
      assistPlayerId: pendingAssistId.value === 'none' ? null : pendingAssistId.value,
      ...(shotLocation ? { shotLocation } : {}),
      period: Math.max(1, game.period ?? 1),
      createdAt: Date.now(),
      createId: () => crypto.randomUUID(),
    })
    if (!editingActionId.value && (action.value === 2 || action.value === 3)) {
      notifyScore(selectedTeamId.value, action.value)
    }
  }

  function commitMissedShot(action: PendingAction) {
    const shotLocation = pendingShotLocation.value ?? undefined
    game.actions = updateMissedShotPlay(game.actions, {
      actionId: editingActionId.value ?? undefined,
      teamId: selectedTeamId.value,
      otherTeamId: game.teams.find((team) => team.id !== selectedTeamId.value)?.id ?? selectedTeamId.value,
      shooterId: pendingScorerId.value,
      value: action.value,
      rebound: pendingReboundId.value,
      ...(shotLocation ? { shotLocation } : {}),
      period: Math.max(1, game.period ?? 1),
      createdAt: Date.now(),
      createId: () => crypto.randomUUID(),
    })
  }

  function commitPlayerAction(action: PendingAction) {
    if (storageErrorKey.value === 'errors.storageFull') return
    const actionType = expertMode.value && action.type === 'rebound' ? 'defensive_rebound' : action.type
    if (action.type === 'foul') {
      if (editingActionId.value) {
        game.actions = game.actions.map((item) =>
          item.id === editingActionId.value
            ? { ...item, playerId: pendingScorerId.value, foulType: pendingFoulType.value ?? undefined }
            : item,
        )
        return
      }
      game.actions.push({
        id: crypto.randomUUID(),
        playerId: pendingScorerId.value,
        teamId: selectedTeamId.value,
        type: action.type,
        value: action.value,
        createdAt: Date.now(),
        foulType: pendingFoulType.value ?? undefined,
        period: Math.max(1, game.period ?? 1),
      })
      return
    }
    if (action.type === 'turnover') {
      if (editingActionId.value) {
        game.actions = game.actions.map((item) =>
          item.id === editingActionId.value
            ? { ...item, playerId: pendingScorerId.value, turnoverType: pendingTurnoverType.value }
            : item,
        )
        return
      }
      game.actions.push({
        id: crypto.randomUUID(),
        playerId: pendingScorerId.value,
        teamId: selectedTeamId.value,
        type: 'turnover',
        value: action.value,
        createdAt: Date.now(),
        turnoverType: pendingTurnoverType.value,
      })
      return
    }
    if (editingActionId.value) {
      if (actionType !== action.type) {
        game.actions = game.actions.map((item) =>
          item.id === editingActionId.value ? { ...item, playerId: pendingScorerId.value, type: actionType } : item,
        )
        return
      }
      game.actions = updateActionPlayer(game.actions, editingActionId.value, pendingScorerId.value)
      return
    }
    game.actions.push({
      id: crypto.randomUUID(),
      playerId: pendingScorerId.value,
      teamId: selectedTeamId.value,
      type: actionType,
      value: action.value,
      createdAt: Date.now(),
    })
  }

  function editAction(action: GameAction) {
    if (storageErrorKey.value === 'errors.storageFull') return
    if (action.playerId === null) return
    selectedTeamId.value = action.teamId
    pendingAction.value = { type: action.type, value: action.value }
    pendingFlowIndex.value = 0
    editingActionId.value = action.id
    pendingScorerId.value = action.playerId
    const assist = action.groupId
      ? game.actions.find((item) => item.groupId === action.groupId && item.type === 'assist')
      : undefined
    pendingAssistId.value = action.type === 'score' && action.value > 1 ? (assist?.playerId ?? 'none') : null
    const rebound =
      action.type === 'missed_shot' && action.groupId
        ? game.actions.find((item) => item.groupId === action.groupId && isReboundType(item.type))
        : undefined
    pendingReboundId.value =
      action.type === 'missed_shot' ? (rebound ? (rebound.playerId ?? 'opponent') : 'none') : null
    pendingShotLocation.value =
      (action.type === 'score' || action.type === 'missed_shot') && action.value > 1
        ? (action.shotLocation ?? null)
        : null
    pendingFoulType.value = action.type === 'foul' ? (action.foulType ?? null) : null
    pendingTurnoverType.value = action.type === 'turnover' ? (action.turnoverType ?? 'turnover') : 'turnover'
  }

  function undoLastSessionAction() {
    if (storageErrorKey.value === 'errors.storageFull') return
    game.actions = undoLastAction(game.actions)
  }

  return {
    scoreNotification,
    pickerPlayers,
    playerFouls,
    pendingAction,
    pendingFlow,
    pendingFlowIndex,
    pendingScorerId,
    pendingAssistId,
    pendingReboundId,
    pendingShotLocation,
    pendingFoulType,
    pendingTurnoverType,
    editingActionId,
    addAction,
    addOpponentScore,
    removeOpponentScore,
    selectPlayer,
    selectAssist,
    selectRebound,
    chooseFoulType,
    chooseTurnoverType,
    goToFlowStep,
    commitPendingAction,
    cancelPendingAction,
    editAction,
    undoLastAction: undoLastSessionAction,
  }
}
