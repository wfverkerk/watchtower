export const commonCopyAliases = {
  'common.cancel': [
    'userProfile.cancel',
    'teamSetup.cancel',
    'controls.cancel',
    'picker.cancel',
    'lineup.cancel',
    'statistics.cancel',
    'sessions.cancelPick',
  ],
  'common.save': ['userProfile.save', 'controls.save', 'lineup.startPeriod', 'sessions.saveMyTeams'],
  'common.back': ['teamSetup.back', 'picker.back', 'roles.back', 'sessions.practiceBack'],
  'common.opponent': ['teamSetup.away', 'teamSetup.stepOpponent', 'picker.reboundOpponent'],
  'common.practiceGame': ['statistics.practiceLabel', 'sessions.practiceTitle', 'sessions.practiceBadge'],
  'common.history': ['app.historyTab', 'sessions.historyTitle'],
  'common.statistics': ['app.statisticsTab', 'statistics.title'],
  'common.playerNumber': ['app.defaultPlayer', 'teamSetup.defaultOpponentPlayer'],
  'common.language': ['app.language', 'userProfile.language'],
  'common.newGameUpper': ['app.newGame', 'teamSetup.eyebrow'],
  'common.sessions': ['diagnostics.sessionCount', 'usageAnalytics.sessions'],
  'common.live': ['scoreboard.live', 'activity.live'],
  'common.startGame': ['scoreboard.start', 'teamSetup.startGame'],
  'common.team': ['teamSetup.stepTeam', 'statistics.team'],
  'common.startingFive': ['teamSetup.starters', 'teamSetup.startingFive'],
  'common.newTeam': ['teamSetup.unnamedTeam', 'teamSetup.newTeam'],
  'common.onCourtCount': ['teamSetup.onCourtCount', 'controls.onCourtCount'],
  'common.name': ['teamSetup.name', 'statistics.playerName'],
  'common.playerName': ['teamSetup.playerName', 'controls.playerName'],
  'common.newGame': ['teamSetup.newGame', 'sessions.new'],
  'common.jerseyNumber': ['controls.jerseyNumber', 'statistics.jersey'],
  'common.rebounds': ['controls.rebounds', 'statistics.metric.rebounds'],
  'common.rebound': ['controls.rebound', 'actions.rebound'],
  'common.assist': ['controls.assist', 'actions.assist'],
  'common.turnover': ['controls.turnover', 'actions.turnover'],
  'common.foul': ['controls.foul', 'actions.foul'],
  'common.block': ['controls.block', 'actions.block'],
  'common.steal': ['controls.steal', 'actions.steal'],
  'common.currentGame': ['statistics.currentMatch', 'sessions.current'],
} as const

const aliasLookup = new Map<string, string>()
for (const [commonKey, aliases] of Object.entries(commonCopyAliases)) {
  for (const alias of aliases) aliasLookup.set(alias, commonKey)
}

export function canonicalCopyKey(key: string) {
  return aliasLookup.get(key) ?? key
}

export function copyAliasKeys(key: string) {
  const aliases = commonCopyAliases[key as keyof typeof commonCopyAliases]
  return aliases ? [...aliases] : [key]
}
