import { isReboundType, type GameAction, type ShotLocation } from './gameTypes'

export function undoLastAction(actions: GameAction[]) {
  const lastAction = actions[actions.length - 1]
  if (!lastAction) return actions
  if (lastAction.groupId) return actions.filter((action) => action.groupId !== lastAction.groupId)
  return actions.slice(0, -1)
}

export function updateActionPlayer(actions: GameAction[], actionId: string, playerId: string) {
  return actions.map((action) => (action.id === actionId ? { ...action, playerId } : action))
}

// The rebound is a player id, or 'opponent' for a rebound by the other team (recorded without a player), or 'none'.
export function updateMissedShotPlay(
  actions: GameAction[],
  input: {
    actionId?: string
    teamId: string
    otherTeamId: string
    shooterId: string
    value: number
    rebound: string | null
    shotLocation?: ShotLocation
    period: number
    createdAt: number
    createId: () => string
  },
) {
  const existingShot = input.actionId
    ? actions.find((action) => action.id === input.actionId && action.type === 'missed_shot')
    : undefined
  const existingRebound = existingShot?.groupId
    ? actions.find((action) => action.groupId === existingShot.groupId && isReboundType(action.type))
    : undefined
  const rebound = input.rebound
  const hasRebound = rebound !== null && rebound !== 'none'
  const groupId = hasRebound ? (existingShot?.groupId ?? input.createId()) : undefined
  let updated = [...actions]
  if (existingShot) {
    updated = updated.map((action) => {
      if (action.id !== existingShot.id) return action
      const shot = { ...action, playerId: input.shooterId }
      delete shot.groupId
      delete shot.shotLocation
      return {
        ...shot,
        ...(input.shotLocation ? { shotLocation: input.shotLocation } : {}),
        ...(groupId ? { groupId } : {}),
      }
    })
  } else {
    updated.push({
      id: input.createId(),
      playerId: input.shooterId,
      teamId: input.teamId,
      type: 'missed_shot',
      value: input.value,
      createdAt: input.createdAt,
      ...(input.shotLocation ? { shotLocation: input.shotLocation } : {}),
      ...(groupId ? { groupId } : {}),
    })
  }
  if (!rebound || rebound === 'none') {
    return existingRebound ? updated.filter((action) => action.id !== existingRebound.id) : updated
  }
  // A rebound by the team that missed is offensive; by the other team it is defensive.
  const reboundTeamId = rebound === 'opponent' ? input.otherTeamId : input.teamId
  const reboundFields = {
    playerId: rebound === 'opponent' ? null : rebound,
    teamId: reboundTeamId,
    type: reboundTeamId === input.teamId ? ('offensive_rebound' as const) : ('defensive_rebound' as const),
    value: 1,
    groupId: groupId!,
  }
  if (existingRebound) {
    return updated.map((action) => (action.id === existingRebound.id ? { ...action, ...reboundFields } : action))
  }
  updated.push({ id: input.createId(), ...reboundFields, createdAt: input.createdAt, period: input.period })
  return updated
}

export function updateScoringPlay(
  actions: GameAction[],
  input: {
    actionId?: string
    teamId: string
    scorerId: string
    value: number
    assistPlayerId: string | null
    shotLocation?: ShotLocation
    period?: number
    createdAt: number
    createId: () => string
  },
) {
  const existingScore = input.actionId
    ? actions.find((action) => action.id === input.actionId && action.type === 'score')
    : undefined
  const existingAssist = existingScore?.groupId
    ? actions.find((action) => action.groupId === existingScore.groupId && action.type === 'assist')
    : undefined
  const groupId = input.assistPlayerId ? (existingScore?.groupId ?? input.createId()) : undefined
  let updated = [...actions]

  if (existingScore) {
    updated = updated.map((action) => {
      if (action.id !== existingScore.id) return action
      const score = { ...action }
      delete score.groupId
      delete score.shotLocation
      return {
        ...score,
        playerId: input.scorerId,
        value: input.value,
        ...(input.shotLocation ? { shotLocation: input.shotLocation } : {}),
        ...(groupId ? { groupId } : {}),
      }
    })
  } else {
    updated.push({
      id: input.createId(),
      playerId: input.scorerId,
      teamId: input.teamId,
      type: 'score',
      value: input.value,
      createdAt: input.createdAt,
      ...(input.period !== undefined ? { period: input.period } : {}),
      ...(input.shotLocation ? { shotLocation: input.shotLocation } : {}),
      ...(groupId ? { groupId } : {}),
    })
  }

  if (input.assistPlayerId) {
    if (existingAssist) {
      updated = updated.map((action) =>
        action.id === existingAssist.id ? { ...action, playerId: input.assistPlayerId ?? action.playerId } : action,
      )
    } else {
      updated.push({
        id: input.createId(),
        playerId: input.assistPlayerId,
        teamId: input.teamId,
        type: 'assist',
        value: 1,
        createdAt: input.createdAt,
        ...((existingScore ? existingScore.period : input.period) !== undefined
          ? { period: existingScore ? existingScore.period : input.period }
          : {}),
        groupId: groupId!,
      })
    }
  } else if (existingAssist) {
    updated = updated.filter((action) => action.id !== existingAssist.id)
  }

  return updated
}
