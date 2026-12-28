import type { GameState } from '../domain/game'
import type { ScheduleGame } from '../domain/schedule'
import type { MatchSession } from './sharedMatch'
import { devNow } from './devClock'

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
  'completed-report',
] as const
export type ServerScenarioName = (typeof serverScenarioNames)[number]

type Scenario = {
  name: ServerScenarioName
  schedule: ScheduleGame[]
  sessions: MatchSession[]
  game: GameState
  scorerId: string | null
}

const scenarioUserId = 'scenario-user'
const currentDateTime = () => {
  const now = new Date(devNow() - 5 * 60_000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}

export function activeServerScenario(): ServerScenarioName | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  const value = new URL(window.location.href).searchParams.get('serverScenario')
  return serverScenarioNames.includes(value as ServerScenarioName) ? (value as ServerScenarioName) : null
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
    'completed-report': 'Afgeronde testwedstrijd met boxscore en schotlocaties',
  }
  return descriptions[name]
}

let state: Scenario | null = null

export function loadServerScenario(name = activeServerScenario()): Scenario | null {
  if (!name) return null
  if (state?.name === name) return state
  const inactive = [
    'foys-live-inactive',
    'foys-in-progress',
    'foys-unknown-status',
    'foys-final',
    'manually-closed',
  ].includes(name)
  const { date, time } =
    name === 'completed-report' ? dateTimeMinutesAgo(24 * 60) : inactive ? dateTimeMinutesAgo(35) : currentDateTime()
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
    'completed-report': 'Final',
  }
  const schedule: ScheduleGame[] =
    name === 'empty'
      ? []
      : [
          {
            id: 'scenario-game',
            kind: 'result',
            date,
            startTime: time,
            homeTeam: "Cady '73 X14-1",
            awayTeam: 'X14-1',
            homeScore: 18,
            awayScore: 16,
            status: scheduleStatus[name],
            venue: 'Testhal',
            homeClub: "Cady '73",
            awayClub: 'Zoebas',
            homeLogoUrl: scenarioLogo('C', '#5d72d9'),
            awayLogoUrl: scenarioLogo('Z', '#f26a36'),
          },
        ]
  const scorerId =
    name === 'own-scorer' || name === 'empty-roster'
      ? scenarioUserId
      : name === 'other-scorer'
        ? 'scenario-other'
        : null
  const sessionStatus = name === 'manually-closed' ? 'closed' : name === 'completed-report' ? 'final' : 'live'
  const sessions: MatchSession[] =
    name === 'empty'
      ? []
      : [
          {
            id: 'scenario-match',
            scheduleId: 'scenario-game',
            startsAt: new Date(
              devNow() - (name === 'completed-report' ? 24 * 60 : inactive ? 35 : 5) * 60_000,
            ).toISOString(),
            teams: [
              { id: 'home', name: "Cady '73 X14-1", color: '#5d72d9' },
              { id: 'away', name: 'X14-1', color: '#f26a36' },
            ],
            status: sessionStatus,
            closed: sessionStatus === 'closed' || sessionStatus === 'final',
            canClose: sessionStatus !== 'final',
            canReview: false,
            homeScore: 18,
            awayScore: 16,
          },
        ]
  const players =
    name === 'empty-roster'
      ? []
      : name === 'completed-report'
        ? completedReportPlayers()
        : [
            { id: 'away-p1', teamId: 'away', name: 'Marley', jerseyNumber: '4', isOnCourt: true },
            { id: 'away-p2', teamId: 'away', name: 'Stef', jerseyNumber: '5', isOnCourt: true },
            { id: 'away-p3', teamId: 'away', name: 'Mees', jerseyNumber: '6', isOnCourt: false },
          ]
  const game: GameState = {
    teams: [
      { id: 'home', name: "Cady '73 X14-1", club: "Cady '73", color: '#5d72d9' },
      { id: 'away', name: 'X14-1', club: 'Zoebas', zoebas: true, color: '#f26a36' },
    ],
    players,
    actions: name === 'completed-report' ? completedReportActions() : [],
    gameStarted: name === 'completed-report',
    period: name === 'completed-report' ? 4 : 0,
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
    case 'match_location_policy':
      return { enabled: false, maxDistanceMetres: 100 }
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
        finishedAt: scenario.name === 'completed-report' ? scenario.sessions[0].startsAt : null,
        officialTrackerId: scenario.name === 'completed-report' ? scenarioUserId : null,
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
    case 'completed_match_report':
      if (scenario.name !== 'completed-report') return null
      return {
        id: 'scenario-match',
        finishedAt: scenario.sessions[0].startsAt,
        trackerId: scenarioUserId,
        gameData: scenario.game,
        snapshot: {
          players: scenario.game.players.map((player) => ({
            id: player.id,
            teamId: player.teamId,
            jerseyNumber: player.jerseyNumber,
            statisticsPrivate: false,
          })),
          actions: scenario.game.actions,
        },
        contributions: [],
        scoreLinks: [],
      }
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
  const now = new Date(devNow() - minutes * 60_000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}

function scenarioLogo(label: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="${color}" stroke="#fff" stroke-width="6"/><text x="60" y="79" text-anchor="middle" font-family="Arial,sans-serif" font-size="56" font-weight="800" fill="#fff">${label}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function completedReportPlayers() {
  return [
    { id: 'away-p1', teamId: 'away', name: 'Sari', jerseyNumber: '7', isOnCourt: false },
    { id: 'away-p2', teamId: 'away', name: 'Noor', jerseyNumber: '11', isOnCourt: false },
    { id: 'away-p3', teamId: 'away', name: 'Tess', jerseyNumber: '23', isOnCourt: false },
    { id: 'away-p4', teamId: 'away', name: 'Mila', jerseyNumber: '31', isOnCourt: false },
    { id: 'home-p1', teamId: 'home', name: 'Marley', jerseyNumber: '4', isOnCourt: false },
    { id: 'home-p2', teamId: 'home', name: 'Stef', jerseyNumber: '5', isOnCourt: false },
    { id: 'home-p3', teamId: 'home', name: 'Mees', jerseyNumber: '6', isOnCourt: false },
    { id: 'home-p4', teamId: 'home', name: 'Jesse', jerseyNumber: '14', isOnCourt: false },
  ]
}

function completedReportActions(): GameState['actions'] {
  const shot = (
    id: string,
    teamId: 'home' | 'away',
    playerId: string,
    value: 1 | 2 | 3,
    x: number,
    y: number,
    missed = false,
  ) => ({
    id,
    teamId,
    playerId,
    type: missed ? ('missed_shot' as const) : ('score' as const),
    value,
    createdAt: Number(id.slice(1)),
    ...(value > 1 ? { shotLocation: { area: 'opponent' as const, x, y } } : {}),
  })
  return [
    shot('s10', 'home', 'home-p1', 3, 20, 42),
    shot('s20', 'home', 'home-p1', 2, 42, 70),
    shot('s30', 'home', 'home-p2', 3, 77, 45),
    shot('s40', 'home', 'home-p2', 2, 62, 67),
    shot('s50', 'home', 'home-p3', 2, 35, 58),
    shot('s60', 'home', 'home-p3', 2, 30, 78),
    shot('s70', 'home', 'home-p4', 2, 68, 75),
    shot('s80', 'home', 'home-p4', 2, 55, 82),
    shot('s90', 'away', 'away-p1', 3, 22, 38),
    shot('s100', 'away', 'away-p1', 2, 45, 62),
    shot('s110', 'away', 'away-p1', 2, 38, 80),
    shot('s120', 'away', 'away-p2', 2, 60, 58),
    shot('s130', 'away', 'away-p2', 2, 74, 72),
    shot('s140', 'away', 'away-p3', 3, 82, 35),
    shot('s150', 'away', 'away-p4', 2, 54, 84),
    shot('s160', 'home', 'home-p1', 2, 50, 45, true),
    shot('s170', 'home', 'home-p2', 3, 18, 64, true),
    shot('s180', 'away', 'away-p1', 3, 67, 34, true),
    shot('s190', 'away', 'away-p3', 2, 28, 76, true),
    { id: 'a1', teamId: 'home', playerId: 'home-p2', type: 'assist', value: 1, createdAt: 25 },
    { id: 'r1', teamId: 'home', playerId: 'home-p3', type: 'offensive_rebound', value: 1, createdAt: 165 },
    { id: 't1', teamId: 'away', playerId: 'away-p2', type: 'turnover', value: 1, createdAt: 125 },
    { id: 'b1', teamId: 'away', playerId: 'away-p4', type: 'block', value: 1, createdAt: 175 },
  ]
}
