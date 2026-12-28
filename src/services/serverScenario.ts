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
  'public-statistics',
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
    'public-statistics': 'Lokale demoteam met meerdere officiële en oefenwedstrijden voor de statistiekenpagina',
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
    'public-statistics': 'Final',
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
    catalogTeamId: name === 'public-statistics' ? 'local-demo-team' : undefined,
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
    case 'user_defaults':
      return { expertMode: false }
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
      if (scenario.name === 'public-statistics') {
        const match = localStatisticsHistory().find((item) => item.id === args.p_match_id)
        if (!match) return null
        return {
          id: match.id,
          finishedAt: match.finishedAt,
          trackerId: match.trackerId,
          gameData: {
            ...match.snapshot,
            teams: match.snapshot.teams,
            players: match.snapshot.players,
            actions: match.snapshot.actions,
            timeline: match.snapshot.timeline,
            gameStarted: true,
            matchInfo: {
              id: match.id,
              date: match.snapshot.matchDate,
              startTime: '18:30',
              startsAt: match.finishedAt,
              venue: 'Testhal',
              ...(match.practice ? { kind: 'practice' as const } : {}),
            },
          },
          snapshot: {
            players: match.snapshot.players.map((player) => ({
              id: player.id,
              teamId: player.teamId,
              jerseyNumber: player.jerseyNumber,
              statisticsPrivate: player.statisticsPrivate,
              isOnCourt: player.isOnCourt,
            })),
            actions: match.snapshot.actions,
            timeline: match.snapshot.timeline,
          },
          contributions: [],
          scoreLinks: [],
        }
      }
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
            isOnCourt: player.isOnCourt,
          })),
          actions: scenario.game.actions,
          timeline: scenario.game.timeline,
        },
        contributions: [],
        scoreLinks: [],
      }
    case 'save_match_scorer_snapshot':
    case 'set_match_live_state':
    case 'set_match_score_link':
      return null
    case 'statistics_my_teams':
      if (scenario.name !== 'public-statistics') return []
      return [{ id: 'local-demo-team', name: 'Zoebas X14-1 (lokaal)', isCoach: false }]
    case 'statistics_roster':
      if (scenario.name !== 'public-statistics' || args.p_team_id !== 'local-demo-team') return []
      return localStatisticsRoster()
    case 'statistics_history':
      if (scenario.name !== 'public-statistics' || args.p_team_id !== 'local-demo-team') return []
      return localStatisticsHistory()
    default:
      throw new Error(`Server scenario does not implement RPC "${name}". Args: ${JSON.stringify(args)}`)
  }
}

export const scenarioTrackerId = scenarioUserId

function localStatisticsRoster() {
  return [
    { id: 'demo-p1', name: 'Milan', jerseyNumber: '4', isPrivate: false },
    { id: 'demo-p2', name: 'Sam', jerseyNumber: '7', isPrivate: false },
    { id: 'demo-p3', name: 'Noor', jerseyNumber: '11', isPrivate: false },
    { id: 'demo-p4', name: 'Jesse', jerseyNumber: '13', isPrivate: false },
    { id: 'demo-p5', name: null, jerseyNumber: '21', isPrivate: true },
  ]
}

function localStatisticsHistory() {
  const roster = localStatisticsRoster()
  const dates = ['2026-12-21', '2026-12-14', '2026-12-07', '2026-12-03']
  const opponents = [
    { name: 'Tigers X14-1', club: 'BC Tigers' },
    { name: 'Lions X14-2', club: 'Lions' },
    { name: 'Comets X14-1', club: 'Comets' },
    { name: 'Fysio Stars', club: 'Zoebas' },
  ]
  const scores = [
    [10, 14, 6, 8, 4],
    [8, 6, 12, 5, 3],
    [15, 7, 9, 4, 6],
    [6, 9, 4, 10, 7],
  ]
  const assists = [
    [3, 4, 2, 1, 2],
    [2, 1, 5, 3, 1],
    [4, 2, 3, 2, 3],
    [1, 3, 2, 4, 2],
  ]
  const rebounds = [
    [5, 8, 3, 7, 4],
    [4, 6, 5, 2, 8],
    [7, 5, 6, 4, 3],
    [3, 4, 7, 6, 5],
  ]

  return dates.map((date, matchIndex) => {
    const players = roster.map((player) => ({
      id: `home-${player.id}`,
      teamId: 'home',
      name: player.name ?? '',
      jerseyNumber: player.jerseyNumber,
      isOnCourt: true,
      statisticsPrivate: player.isPrivate,
    }))
    const actions = roster.flatMap((player, playerIndex) => {
      const prefix = `${matchIndex + 1}${playerIndex + 1}`
      const playerId = `home-${player.id}`
      const points = scores[matchIndex]![playerIndex]!
      const shotValues = demoShotValues(points, matchIndex + playerIndex)
      return [
        ...shotValues.map((value, index) => ({
          id: `score-${prefix}-${index}`,
          teamId: 'home',
          playerId,
          type: 'score' as const,
          value,
          createdAt: Number(`${matchIndex + 1}${playerIndex + 1}${index + 1}`),
          ...(value > 1 ? { shotLocation: demoShotLocation(matchIndex, playerIndex, index, value as 2 | 3) } : {}),
        })),
        ...Array.from({ length: assists[matchIndex]![playerIndex]! }, (_, index) => ({
          id: `assist-${prefix}-${index}`,
          teamId: 'home',
          playerId,
          type: 'assist' as const,
          value: 1,
          createdAt: Number(`${matchIndex + 1}${playerIndex + 1}${index + 2}`),
        })),
        ...Array.from({ length: rebounds[matchIndex]![playerIndex]! }, (_, index) => ({
          id: `rebound-${prefix}-${index}`,
          teamId: 'home',
          playerId,
          type: 'rebound' as const,
          value: 1,
          createdAt: Number(`${matchIndex + 2}${playerIndex + 1}${index + 1}`),
        })),
        ...(playerIndex % 2 === 0
          ? [
              {
                id: `turnover-${prefix}`,
                teamId: 'home',
                playerId,
                type: 'turnover' as const,
                value: 1,
                createdAt: Number(`${matchIndex + 3}${playerIndex + 1}1`),
              },
            ]
          : []),
        ...(playerIndex === 2
          ? [
              {
                id: `block-${prefix}`,
                teamId: 'home',
                playerId,
                type: 'block' as const,
                value: 1,
                createdAt: Number(`${matchIndex + 4}${playerIndex + 1}1`),
              },
            ]
          : []),
        ...(playerIndex === 1
          ? [
              {
                id: `steal-${prefix}`,
                teamId: 'home',
                playerId,
                type: 'steal' as const,
                value: 1,
                createdAt: Number(`${matchIndex + 5}${playerIndex + 1}1`),
              },
            ]
          : []),
        {
          id: `miss-${prefix}`,
          teamId: 'home',
          playerId,
          type: 'missed_shot' as const,
          value: 2,
          createdAt: Number(`${matchIndex + 6}${playerIndex + 1}1`),
          shotLocation: demoShotLocation(matchIndex, playerIndex, 9, 2),
        },
      ]
    })
    const finishedAt = `${date}T18:30:00.000Z`
    const opponent = opponents[matchIndex]!

    return {
      id: `local-demo-match-${matchIndex + 1}`,
      finishedAt,
      trackerId: scenarioUserId,
      snapshotUpdatedAt: finishedAt,
      practice: matchIndex === 3,
      teamClubs: { home: 'Zoebas', away: opponent.club },
      canEdit: false,
      links: {},
      contributions: [],
      scoreLinks: [],
      snapshot: {
        teams: [
          { id: 'home', name: 'X14-1', club: 'Zoebas', zoebas: true, color: '#f26a36' },
          { id: 'away', name: opponent.name, club: opponent.club, color: '#536fbd' },
        ],
        players,
        actions,
        timeline: [{ id: `period-${matchIndex + 1}`, type: 'period_start' as const, period: 1, createdAt: 0 }],
        matchDate: date,
        catalogTeamId: 'local-demo-team',
      },
    }
  })
}

function demoShotValues(points: number, offset: number) {
  const values: (1 | 2 | 3)[] = []
  let remaining = points
  while (remaining > 0) {
    const useThree = remaining >= 3 && (remaining % 2 === 1 || (offset + values.length) % 3 === 0)
    const value = remaining === 1 ? 1 : useThree ? 3 : 2
    values.push(value)
    remaining -= value
  }
  return values
}

function demoShotLocation(matchIndex: number, playerIndex: number, shotIndex: number, value: 2 | 3) {
  const seed = matchIndex * 17 + playerIndex * 11 + shotIndex * 7
  if (value === 3) {
    return {
      area: 'opponent' as const,
      x: 12 + ((seed * 7) % 77),
      y: 35 + ((seed * 5) % 28),
    }
  }
  return {
    area: 'opponent' as const,
    x: 24 + ((seed * 9) % 53),
    y: 18 + ((seed * 4) % 52),
  }
}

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
