import type { GameState } from '../domain/game'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from './sharedMatch'

export const serverScenarioNames = [
  'empty',
  'no-scorer',
  'other-scorer',
  'own-scorer',
  'empty-roster',
  'foys-live-inactive',
  'foys-in-progress',
  'foys-unknown-status',
  'foys-final',
  'manually-closed',
  'starts-in-15-minutes',
] as const
export type ServerScenarioName = typeof serverScenarioNames[number]

type Scenario = {
  name: ServerScenarioName
  schedule: ScheduleGame[]
  sessions: MatchSession[]
  game: GameState
  scorerId: string | null
}

const scenarioUserId = 'scenario-user'
const currentDateTime = () => {
  const now = new Date(Date.now() - 5 * 60_000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}

export function activeServerScenario(): ServerScenarioName | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  const value = new URL(window.location.href).searchParams.get('serverScenario')
  return serverScenarioNames.includes(value as ServerScenarioName) ? value as ServerScenarioName : null
}

export function serverScenarioDescription(name: ServerScenarioName) {
  const descriptions: Record<ServerScenarioName, string> = {
    empty: 'Leeg antwoord: geen agenda of sessies',
    'no-scorer': 'Actieve wedstrijd zonder aangewezen scorer',
    'other-scorer': 'Actieve wedstrijd met een andere scorer',
    'own-scorer': 'Actieve wedstrijd waar dit apparaat scorer is',
    'empty-roster': 'Actieve sessie waarvan de server nog geen spelers bevat',
    'foys-live-inactive': 'FOYS Live, 35 minuten zonder registratie-activiteit',
    'foys-in-progress': 'FOYS “In progress”, 35 minuten zonder registratie-activiteit',
    'foys-unknown-status': 'FOYS onbekende/lege status, 35 minuten zonder registratie-activiteit',
    'foys-final': 'FOYS heeft de wedstrijd definitief gemaakt',
    'manually-closed': 'Actieve FOYS-wedstrijd die in Watchtower handmatig is gesloten',
    'starts-in-15-minutes': 'Wedstrijd opent exact 15 minuten vóór aanvang',
  }
  return descriptions[name]
}

let state: Scenario | null = null

export function loadServerScenario(name = activeServerScenario()): Scenario | null {
  if (!name) return null
  if (state?.name === name) return state
  const inactive = ['foys-live-inactive', 'foys-in-progress', 'foys-unknown-status', 'foys-final', 'manually-closed'].includes(name)
  const { date, time } = name === 'starts-in-15-minutes'
    ? dateTimeMinutesAgo(-15)
    : inactive ? dateTimeMinutesAgo(35) : currentDateTime()
  const scheduleStatus: Record<ServerScenarioName, string> = {
    empty: '',
    'no-scorer': 'Live',
    'other-scorer': 'Live',
    'own-scorer': 'Live',
    'empty-roster': 'Live',
    'foys-live-inactive': 'Live',
    'foys-in-progress': 'In progress',
    'foys-unknown-status': '',
    'foys-final': 'Final',
    'manually-closed': 'Live',
    'starts-in-15-minutes': '',
  }
  const schedule: ScheduleGame[] = name === 'empty' ? [] : [{
    id: 'scenario-game',
    kind: 'result',
    date,
    startTime: time,
    homeTeam: 'Cady \'73 X14-1',
    awayTeam: 'X14-1',
    homeScore: 18,
    awayScore: 16,
    status: scheduleStatus[name],
    venue: 'Testhal',
    homeClub: 'Cady \'73',
    awayClub: 'Zoebas',
  }]
  const scorerId = name === 'own-scorer' || name === 'empty-roster'
    ? scenarioUserId
    : name === 'other-scorer' ? 'scenario-other' : null
  const sessionStatus = name === 'foys-final' || name === 'manually-closed'
    ? 'closed'
    : name === 'starts-in-15-minutes' ? 'open' : 'live'
  const sessions: MatchSession[] = name === 'empty' ? [] : [{
    id: 'scenario-match',
    scheduleId: 'scenario-game',
    startsAt: new Date(Date.now() + (name === 'starts-in-15-minutes' ? 15 : -(inactive ? 35 : 5)) * 60_000).toISOString(),
    teams: [
      { id: 'home', name: 'Cady \'73 X14-1', color: '#5d72d9' },
      { id: 'away', name: 'X14-1', color: '#f26a36' },
    ],
    status: sessionStatus,
    closed: sessionStatus === 'closed',
    canClose: true,
    canReview: false,
    homeScore: 18,
    awayScore: 16,
  }]
  const players = name === 'empty-roster' ? [] : [
    { id: 'away-p1', teamId: 'away', name: 'Marley', jerseyNumber: '4', isOnCourt: true },
    { id: 'away-p2', teamId: 'away', name: 'Stef', jerseyNumber: '5', isOnCourt: true },
    { id: 'away-p3', teamId: 'away', name: 'Mees', jerseyNumber: '6', isOnCourt: false },
  ]
  const game: GameState = {
    teams: [
      { id: 'home', name: 'Cady \'73 X14-1', club: 'Cady \'73', color: '#5d72d9' },
      { id: 'away', name: 'X14-1', club: 'Zoebas', zoebas: true, color: '#f26a36' },
    ],
    players,
    actions: [],
    gameStarted: false,
    period: 0,
    catalogTeamId: undefined,
    matchInfo: { id: 'scenario-game', date, startTime: time, venue: 'Testhal', startsAt: sessions[0]?.startsAt },
  }
  state = { name, schedule, sessions, game, scorerId }
  return state
}

export function scenarioSchedule() {
  return loadServerScenario()?.schedule ?? null
}

export function scenarioGame() {
  return loadServerScenario()?.game ?? null
}

export async function scenarioRpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const scenario = state ?? loadServerScenario()
  if (!scenario) throw new Error(`No active server scenario for ${name}.`)
  switch (name) {
    case 'list_match_sessions':
      return scenario.sessions
    case 'open_schedule_session':
      return { match_id: 'scenario-match', game_data: scenario.game }
    case 'join_match_session':
      return { match_id: 'scenario-match', game_data: scenario.game }
    case 'transfer_match_scorer': {
      const previousScorerId = state!.scorerId
      state!.scorerId = scenarioUserId
      return { scorerId: scenarioUserId, previousScorerId, changed: true }
    }
    case 'release_match_scorer':
      state!.scorerId = null
      return { released: true, previousScorerId: scenarioUserId }
    case 'match_scorers':
      return {
        finishedAt: null,
        officialTrackerId: null,
        liveTrackerId: state!.scorerId ?? scenarioUserId,
        scorerId: state!.scorerId,
        scorerName: state!.scorerId === 'scenario-other' ? 'Andere scorer' : 'Gesimuleerde scorer',
        canTakeOver: state!.scorerId !== scenarioUserId,
        scorers: [
          { id: scenarioUserId, name: 'Gesimuleerde scorer', updatedAt: new Date().toISOString() },
          { id: 'scenario-other', name: 'Andere scorer', updatedAt: new Date().toISOString() },
        ],
      }
    case 'my_match_snapshot':
      return scenario.game.players.length
        ? {
            revision: 1,
            snapshot: {
              teams: scenario.game.teams,
              players: scenario.game.players,
              actions: scenario.game.actions,
              catalogTeamId: scenario.game.catalogTeamId,
            },
          }
        : null
    case 'save_match_scorer_snapshot':
    case 'set_match_live_state':
    case 'set_match_score_link':
      return null
    default:
      throw new Error(`Server scenario does not implement RPC "${name}". Args: ${JSON.stringify(args)}`)
  }
}

export const scenarioTrackerId = scenarioUserId

function dateTimeMinutesAgo(minutes: number) {
  const now = new Date(Date.now() - minutes * 60_000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}
