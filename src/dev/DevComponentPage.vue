<script setup lang="ts">
import { computed, defineComponent, h, onErrorCaptured, ref, watch, type Component } from 'vue'
import { createInitialGameState, getPeriodScores, getScore, type GameAction, type RecentAction } from '../domain/game'
import type { MatchTimelineEvent } from '../domain/matchTimeline'
import type { ScheduleGame } from '../domain/schedule'
import type { TeamProfile } from '../services/teamProfiles'
import type { StatisticsMatch, StatisticsPlayer } from '../services/statistics'

type RawModule = Component
type RawModules = Record<string, RawModule>
type PreviewScene = { label: string; props?: Record<string, unknown>; slot?: string }
type CatalogItem = {
  name: string
  path: string
  group: string
  component: Component
  source: string
}

const modules = import.meta.glob(['../ui/*.vue', '../features/**/*.vue', '../pages/*.vue'], {
  eager: true,
  import: 'default',
}) as RawModules
const sources = import.meta.glob(['../ui/*.vue', '../features/**/*.vue', '../pages/*.vue'], {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

const game = createInitialGameState('nl')
game.teams[0] = { ...game.teams[0], name: 'Zoebas X12-1', club: 'Zoebas', color: '#f26a36', zoebas: true }
game.teams[1] = { ...game.teams[1], name: 'Tigers U12-2', club: 'BC Tigers', color: '#536fbd' }
game.players = game.players.map((player, index) => ({
  ...player,
  name:
    ['Milan', 'Viggo', 'Sam', 'Jesse', 'Noor', 'Alex', 'Daan', 'Finn', 'Luca', 'Mo'][index] ?? `Speler ${index + 1}`,
  jerseyNumber: String([4, 7, 11, 13, 15, 2, 5, 8, 9, 12][index] ?? index + 1),
}))
game.gameStarted = true
game.period = 2
game.actions = [
  {
    id: 'score-1',
    playerId: game.players[0]!.id,
    teamId: 'home',
    type: 'score',
    value: 2,
    createdAt: Date.now() - 90_000,
  },
  {
    id: 'foul-1',
    playerId: game.players[1]!.id,
    teamId: 'home',
    type: 'foul',
    value: 0,
    createdAt: Date.now() - 45_000,
    foulType: 'P',
  },
  { id: 'score-2', playerId: null, teamId: 'away', type: 'score', value: 3, createdAt: Date.now() - 20_000 },
]

const teams = game.teams
const players = game.players
const scheduleGame: ScheduleGame = {
  id: 'demo-game',
  kind: 'program',
  date: '2026-12-16',
  startTime: '18:30',
  homeTeam: 'Zoebas X12-1',
  awayTeam: 'Tigers U12-2',
  homeScore: 48,
  awayScore: 42,
  status: 'scheduled',
  venue: 'Sporthal Aan de Rijn',
  homeClub: 'Zoebas',
  awayClub: 'BC Tigers',
  homePosition: 2,
  awayPosition: 4,
}
const sections = [
  {
    group: 'young',
    teams: [
      { key: 'x10', label: 'Zoebas X10-1' },
      { key: 'x12', label: 'Zoebas X12-1' },
    ],
  },
  {
    group: 'middle',
    teams: [
      { key: 'u14', label: 'Zoebas U14-1' },
      { key: 'u16', label: 'Zoebas U16-2' },
    ],
  },
] as const
const opponentTeams = [
  { id: 'tigers', name: 'Tigers U12-2', club: 'BC Tigers', logoPath: '' },
  { id: 'lions', name: 'Lions U12-1', club: 'BC Lions', logoPath: '' },
]
const profiles: TeamProfile[] = [
  {
    id: 'zoebas',
    name: 'Zoebas X12-1',
    catalogTeamId: 'x12',
    players: players.slice(0, 5).map((player) => ({
      id: player.id,
      name: player.name,
      jerseyNumber: player.jerseyNumber,
      isParticipating: true,
      isOnCourt: true,
    })),
  },
  {
    id: 'tigers',
    name: 'Tigers U12-2',
    players: players.slice(5).map((player) => ({
      id: player.id,
      name: player.name,
      jerseyNumber: player.jerseyNumber,
      isParticipating: true,
      isOnCourt: false,
    })),
  },
]
const roster: StatisticsPlayer[] = players.slice(0, 5).map((player) => ({
  id: player.id,
  name: player.name,
  jerseyNumber: player.jerseyNumber,
  isPrivate: false,
}))
const statisticsMatch: StatisticsMatch = {
  id: 'history-1',
  finishedAt: '2026-12-14T12:30:00.000Z',
  trackerId: 'tracker-1',
  snapshotUpdatedAt: '2026-12-14T12:31:00.000Z',
  game,
  matchDate: '2026-12-14',
  links: {},
  canEdit: true,
  practice: false,
}
const stats = {
  points: 12,
  twoPointMade: 4,
  threePointMade: 1,
  freeThrowMade: 1,
  rebounds: 5,
  offensiveRebounds: 2,
  defensiveRebounds: 3,
  assists: 4,
  turnovers: 2,
  steals: 1,
  blocks: 1,
  fouls: 2,
  madeShots: 6,
  missedShots: 3,
  personalFouls: 2,
  fieldGoals: { made: 6, attempted: 9 },
  twoPointers: { made: 5, attempted: 7 },
  threePointers: { made: 1, attempted: 2 },
  freeThrows: { made: 1, attempted: 2 },
}
const teamStats = [
  {
    teamId: 'home',
    offensiveRebounds: 4,
    defensiveRebounds: 8,
    legacyRebounds: 1,
    assists: 9,
    turnovers: 5,
    fouls: 7,
    blocks: 2,
    steals: 4,
    missedShots: 11,
  },
  {
    teamId: 'away',
    offensiveRebounds: 3,
    defensiveRebounds: 7,
    legacyRebounds: 0,
    assists: 6,
    turnovers: 8,
    fouls: 9,
    blocks: 1,
    steals: 3,
    missedShots: 14,
  },
]

const activityCreatedAt = Date.now() - 5_000
const activityAction = (id: string, type: GameAction['type'], details: Partial<GameAction> = {}): RecentAction => ({
  action: {
    id,
    playerId: game.players[0]!.id,
    teamId: 'home',
    type,
    value: 1,
    createdAt: activityCreatedAt,
    ...details,
  },
  assistName: type === 'score' && details.playerId !== null ? 'Sam' : '',
  assistPlayerId: type === 'score' && details.playerId !== null ? game.players[2]!.id : undefined,
  ...(type === 'foul' && details.foulType === 'P' ? { personalFoulNumber: 3 } : {}),
})
const activityActions: RecentAction[] = [
  activityAction('preview-score', 'score', { value: 2, groupId: 'score-play' }),
  activityAction('preview-miss', 'missed_shot', { value: 3, groupId: 'miss-play', playerId: game.players[1]!.id }),
  activityAction('preview-offensive-rebound', 'offensive_rebound', { playerId: game.players[2]!.id }),
  activityAction('preview-defensive-rebound', 'defensive_rebound', { playerId: game.players[3]!.id }),
  activityAction('preview-rebound', 'rebound', { teamId: 'away', playerId: null }),
  activityAction('preview-assist', 'assist', { playerId: game.players[4]!.id, groupId: 'score-play' }),
  activityAction('preview-turnover', 'turnover', { turnoverType: 'travel' }),
  activityAction('preview-foul', 'foul', { foulType: 'P', playerId: game.players[1]!.id }),
  activityAction('preview-block', 'block', { playerId: game.players[2]!.id }),
  activityAction('preview-steal', 'steal', { playerId: game.players[3]!.id }),
  activityAction('preview-opponent-score', 'score', { value: 2, teamId: 'away', playerId: null }),
]
const activityTimeline: MatchTimelineEvent[] = [
  { id: 'preview-period-start', type: 'period_start', period: 2, createdAt: activityCreatedAt - 1_000 },
  {
    id: 'preview-substitution',
    type: 'substitution',
    period: 2,
    createdAt: activityCreatedAt - 500,
    out: [{ id: game.players[1]!.id, name: game.players[1]!.name, jerseyNumber: game.players[1]!.jerseyNumber }],
    in: [{ id: game.players[3]!.id, name: game.players[3]!.name, jerseyNumber: game.players[3]!.jerseyNumber }],
  },
  { id: 'preview-period-end', type: 'period_end', period: 2, createdAt: activityCreatedAt },
]

const baseProps: Record<string, Record<string, unknown>> = {
  ActivityPanel: {
    teams,
    recentActions: game.actions.map((action) => ({
      action,
      assistName: action.type === 'score' && action.playerId ? 'Sam' : '',
      ...(action.type === 'foul' && action.foulType === 'P' ? { personalFoulNumber: 1 } : {}),
    })),
    timeline: [],
    youth: true,
    teamStats,
    playerName: (id: string) => players.find((player) => player.id === id)?.name ?? 'Speler',
    playerNumber: (id: string) => players.find((player) => player.id === id)?.jerseyNumber ?? '',
    canUndo: true,
    playerFouls: { 'home-2': 2 },
    mockupLabels: true,
  },
  BaseDialog: { modal: false, variant: 'standard', label: 'Componentvoorbeeld' },
  CurrentMatchCard: {
    scorers: {
      finishedAt: null,
      officialTrackerId: 'tracker-1',
      liveTrackerId: 'tracker-1',
      canManageLive: true,
      scorerId: null,
      scorers: [{ id: 'tracker-1', name: 'Vandaag', updatedAt: '2026-12-16T14:00:00.000Z' }],
    },
    busy: false,
    liveScorerId: 'tracker-1',
    scorerId: 'tracker-1',
    teamId: 'team-1',
    currentTeamId: 'team-1',
    syncStatus: 'synced',
  },
  DialogHeader: { eyebrow: 'Zoebas X12-1', title: 'Kies een speler' },
  EventOptionButton: { label: 'Geen assist', special: true },
  FavoriteTeamEditor: {
    title: 'Favorieten',
    sections,
    selected: ['x12', 'u16'],
    allSelected: false,
    selectAllLabel: 'Alles selecteren',
    deselectAllLabel: 'Alles wissen',
    saveLabel: 'Opslaan',
  },
  FoulMarker: { count: 5 },
  GameActionButton: { primary: '+2', caption: '2PT Made', variant: 'scoring' },
  GameControls: {
    teamId: 'home',
    teamPlayers: players.slice(0, 5),
    gameStarted: true,
    canStart: true,
    awaitingFirstPeriod: false,
    expertMode: false,
    mockupLabels: true,
  },
  JoinSidePicker: { homeName: 'Zoebas X12-1', awayName: 'Tigers U12-2', homeClub: 'Zoebas', awayClub: 'BC Tigers' },
  LineupDialog: {
    teamName: 'Zoebas X12-1',
    players: players.slice(0, 6),
    selectedPlayerIds: ['home-1', 'home-2'],
    periodLabel: '2',
    error: '',
    playerFouls: { 'home-2': 5 },
  },
  LiveMatchPage: { matchId: 'demo-match', initialGame: game, embedded: true },
  MatchSetupStep: {
    opponentName: 'Tigers U12-2',
    manualStart: '18:30',
    opponentTeams,
    loading: false,
    error: '',
    matches: [
      {
        id: 'match-1',
        date: '2026-12-16',
        startTime: '18:30',
        homeTeamName: 'Zoebas X12-1',
        awayTeamName: 'Tigers U12-2',
        homeScore: null,
        awayScore: null,
        status: 'planned',
        venue: 'Sporthal',
      },
    ],
    upcomingMatches: [],
    pastMatches: [],
    selectedId: null,
    recommendedId: null,
    hasSelection: false,
    formatDate: () => 'Vandaag · 18:30',
  },
  MatchViewerPage: { matchId: 'demo-match' },
  OpponentRosterEditor: {
    players: players
      .slice(5)
      .map((player) => ({ id: player.id, name: player.name, jerseyNumber: player.jerseyNumber })),
    title: 'Tegenstander',
    countLabel: '5 spelers',
    numberLabel: 'Nummer',
    nameLabel: 'Naam',
    presentLabel: 'Aanwezig',
    addLabel: 'Speler toevoegen',
    removeLabel: 'Verwijderen',
  },
  OpponentSetupStep: {
    opponentName: 'Tigers U12-2',
    teamName: 'Zoebas X12-1',
    opponentTeams,
    players: players
      .slice(5)
      .map((player) => ({ id: player.id, name: player.name, jerseyNumber: player.jerseyNumber })),
    countLabel: '5 spelers',
    error: '',
  },
  OpponentTeamInput: {
    modelValue: 'Tigers',
    teams: opponentTeams,
    label: 'Tegenstander',
    placeholder: 'Zoek een team',
  },
  PageHeader: { eyebrow: 'Overzicht', title: 'Componenten' },
  PlayerButton: { player: players[0], foulCount: 2, variant: 'tile' },
  PlayerPickerDialog: {
    action: { type: 'score', value: 2 },
    flow: ['player', 'assist'],
    stepIndex: 0,
    teamName: 'Zoebas X12-1',
    players: players.slice(0, 5),
    scorerId: players[0]!.id,
    assistPlayerId: null,
    reboundId: null,
    shotLocation: null,
    editing: false,
    foulType: null,
    turnoverType: 'turnover',
    playerFouls: { [players[1]!.id]: 5 },
  },
  PlayerPickerStep: {
    step: 'player',
    action: { type: 'score', value: 2 },
    players: players.slice(0, 5),
    scorerId: players[0]!.id,
    assistPlayerId: null,
    reboundId: null,
    shotLocation: null,
    editing: false,
    foulType: null,
    turnoverType: 'turnover',
    playerFouls: { [players[1]!.id]: 5 },
  },
  PlayerSelectionList: {
    players: players.slice(0, 5),
    playerFouls: { [players[1]!.id]: 5 },
    selectedIds: [players[0]!.id],
  },
  PlayerStatisticsCard: {
    roster,
    summaries: [{ player: roster[0]!, games: 1, totals: stats, plusMinus: 8 }],
    teamName: 'Zoebas X12-1',
    recentForm: [
      {
        code: 'W',
        label: 'Winst',
        result: 'win',
        match: {
          homeClub: 'Zoebas',
          homeTeam: 'X12-1',
          awayClub: 'Tigers',
          awayTeam: 'U12-1',
          homeScore: 52,
          awayScore: 44,
        },
      },
      {
        code: 'W',
        label: 'Winst',
        result: 'win',
        match: {
          homeClub: 'Lions',
          homeTeam: 'U12-2',
          awayClub: 'Zoebas',
          awayTeam: 'X12-1',
          homeScore: 43,
          awayScore: 48,
        },
      },
      {
        code: 'D',
        label: 'Gelijk',
        result: 'draw',
        match: {
          homeClub: 'Zoebas',
          homeTeam: 'X12-1',
          awayClub: 'Bears',
          awayTeam: 'U12-1',
          homeScore: 40,
          awayScore: 40,
        },
      },
      {
        code: 'L',
        label: 'Verlies',
        result: 'loss',
        match: {
          homeClub: 'Eagles',
          homeTeam: 'U12-1',
          awayClub: 'Zoebas',
          awayTeam: 'X12-1',
          homeScore: 45,
          awayScore: 37,
        },
      },
      {
        code: 'W',
        label: 'Winst',
        result: 'win',
        match: {
          homeClub: 'Zoebas',
          homeTeam: 'X12-1',
          awayClub: 'Hawks',
          awayTeam: 'U12-1',
          homeScore: 46,
          awayScore: 39,
        },
      },
    ],
  },
  PracticePage: { configured: true, hasCurrentGame: false, displayName: 'Milan' },
  RosterEditor: {
    profile: profiles[0],
    club: 'Zoebas',
    disabled: false,
    clearCourtOnAbsence: true,
    showSharedJerseysHint: true,
    error: '',
  },
  RosterPlayerRow: { player: profiles[0]!.players[0], numberLabel: 'Nummer', nameLabel: 'Naam' },
  ScheduleDayList: {
    title: 'Programma',
    days: [{ date: scheduleGame.date, games: [scheduleGame] }],
    empty: 'Geen wedstrijden',
    formatDay: () => 'Woensdag 16 december',
    expanded: () => true,
  },
  ScheduleGameCard: { game: scheduleGame, mode: 'upcoming', clickable: true },
  ScheduleSide: { team: 'Zoebas X12-1', club: 'Zoebas', position: 2 },
  Scoreboard: {
    teams,
    scores: getScore(game),
    scoreNotification: null,
    gameStarted: true,
    canFinishMatch: true,
    canStart: true,
    canStartNewMatch: false,
    period: 2,
    youth: true,
    teamFouls: { home: 3, away: 5 },
    periodScores: getPeriodScores({ ...game, period: 2 }),
    mockupLabels: true,
  },
  ScorerRoleDialog: {
    homeName: 'Zoebas X12-1',
    awayName: 'Tigers U12-2',
    homeClub: 'Zoebas',
    awayClub: 'BC Tigers',
    trackedSide: null,
    busy: false,
  },
  ShotLocationPicker: { location: { area: 'opponent', x: 55, y: 35 } },
  StatisticsHistoryCard: {
    matches: [statisticsMatch],
    roster,
    busy: false,
    matchLabel: () => 'Zoebas 48 – 42 Tigers',
    displayPlayer: (player: StatisticsPlayer) => player.name ?? 'Privé',
  },
  StatisticsMetricGrid: {
    items: [
      { key: 'points', value: 48, label: 'Punten' },
      { key: 'rebounds', value: 21, label: 'Rebounds' },
      { key: 'assists', value: 12, label: 'Assists' },
    ],
  },
  StatisticsPage: { matchLink: null, syncStatus: 'synced', currentTeamId: 'team-1' },
  TeamSelectionCard: {
    busy: false,
    teams: [{ id: 'team-1', name: 'Zoebas X12-1', isCoach: true }],
    teamId: 'team-1',
  },
  TeamCatalogStep: {
    sections,
    selectedId: 'x12',
    loading: false,
    cached: false,
    empty: false,
    practice: false,
    disabled: false,
    localOnly: false,
    localName: '',
  },
  TeamLogo: { name: 'Onbekend team', placeholder: true },
  TeamMatchList: {
    title: 'Programma',
    matches: [
      {
        id: 'match-1',
        date: '2026-12-16',
        startTime: '18:30',
        homeTeamName: 'Zoebas X12-1',
        awayTeamName: 'Tigers U12-2',
        homeScore: null,
        awayScore: null,
        status: 'planned',
        venue: 'Sporthal',
      },
    ],
    selectedId: null,
    recommendedId: 'match-1',
    recommendedLabel: 'Aanbevolen',
    cancelledLabel: 'Afgelast',
    formatDate: () => 'Vandaag · 18:30',
    formatVenue: (venue: string) => venue,
  },
  TeamScore: { team: teams[0], side: 'home', points: 48, fouls: 3, notifications: [], readOnly: false },
  TeamSelectionGrid: { sections, selected: ['x12'], variant: 'catalog' },
  TeamSetupDialog: {
    profiles,
    selectedProfileIds: ['zoebas', 'tigers'],
    catalogTeams: [
      {
        id: 'x12',
        name: 'Zoebas X12-1',
        sourceTeamId: 'source-1',
        playerNames: players.slice(0, 5).map((player) => player.name),
      },
    ],
    catalogLoading: false,
    catalogError: '',
    catalogCached: true,
    canCancel: true,
    error: '',
    localOnly: true,
  },
  ThankYouOverlay: {
    teams: [
      { id: 'home', name: 'Zoebas X12-1', points: 48 },
      { id: 'away', name: 'Tigers U12-2', points: 42 },
    ],
    duration: 60_000,
  },
  UpcomingGamesPage: {
    configured: true,
    hasCurrentGame: false,
    displayName: 'Milan',
    currentMatchId: null,
    practiceGame: null,
  },
  UserProfileDialog: {
    profile: { displayName: 'Milan', locale: 'nl', expertMode: false, keepScreenAwake: true },
    error: '',
  },
  AppButton: { variant: 'primary' },
  AppCard: { title: 'Kaarttitel' },
  AppNotice: { tone: 'info' },
  StatusBadge: { status: 'live' },
}

const slots: Record<string, string> = {
  AppButton: 'Opslaan',
  AppCard: 'Hier staat de inhoud van de kaart.',
  AppNotice: 'Dit is een informatieve melding.',
  BaseDialog: 'Dialooginhoud',
  PageHeader: 'Actie',
  StatusBadge: 'Live',
  TeamLogo: 'Teamlogo',
}

const scenes: Record<string, PreviewScene[]> = {
  ActivityPanel: [
    { label: 'Alles', props: { recentActions: activityActions, timeline: activityTimeline } },
    { label: 'Score', props: { recentActions: [activityActions[0]], timeline: [] } },
    { label: 'Tegenstanderscore', props: { recentActions: [activityActions[10]], timeline: [] } },
    { label: 'Gemist', props: { recentActions: [activityActions[1]], timeline: [] } },
    { label: 'Aanvallende rebound', props: { recentActions: [activityActions[2]], timeline: [] } },
    { label: 'Verdedigende rebound', props: { recentActions: [activityActions[3]], timeline: [] } },
    { label: 'Algemene rebound', props: { recentActions: [activityActions[4]], timeline: [] } },
    { label: 'Assist', props: { recentActions: [activityActions[5]], timeline: [] } },
    { label: 'Balverlies', props: { recentActions: [activityActions[6]], timeline: [] } },
    { label: 'Fout', props: { recentActions: [activityActions[7]], timeline: [] } },
    { label: 'Block', props: { recentActions: [activityActions[8]], timeline: [] } },
    { label: 'Steal', props: { recentActions: [activityActions[9]], timeline: [] } },
    { label: 'Periode gestart', props: { recentActions: [], timeline: [activityTimeline[0]] } },
    { label: 'Wissel', props: { recentActions: [], timeline: [activityTimeline[1]] } },
    { label: 'Periode beëindigd', props: { recentActions: [], timeline: [activityTimeline[2]] } },
  ],
  AppButton: [
    { label: 'Primair', props: { variant: 'primary' }, slot: 'Primair' },
    { label: 'Secundair', props: { variant: 'secondary' }, slot: 'Secundair' },
    { label: 'Gevaar', props: { variant: 'danger' }, slot: 'Verwijderen' },
    { label: 'Uitgeschakeld', props: { variant: 'primary', disabled: true }, slot: 'Niet beschikbaar' },
  ],
  AppNotice: [
    { label: 'Info', props: { tone: 'info' }, slot: 'Je gegevens zijn opgeslagen.' },
    { label: 'Fout', props: { tone: 'error' }, slot: 'De verbinding kon niet worden opgeslagen.' },
  ],
  EventOptionButton: [
    { label: 'Normaal', props: { selected: false, special: false, label: 'Persoonlijk' }, slot: '' },
    { label: 'Geselecteerd', props: { selected: true, label: 'Geen assist', special: true }, slot: '' },
  ],
  FoulMarker: [
    { label: 'Onder limiet', props: { count: 4 } },
    { label: 'Limiet bereikt', props: { count: 5 } },
  ],
  GameActionButton: [
    { label: 'Standaard', props: { variant: 'default', primary: 'REB', caption: 'Rebound' } },
    { label: 'Score', props: { variant: 'scoring', primary: '+3', caption: 'Driepunter' } },
    { label: 'Gemist', props: { variant: 'missed', primary: '3', caption: 'Gemist' } },
    { label: 'Incident', props: { variant: 'incident', primary: 'FOUL', caption: 'Overtreding' } },
    { label: 'Assist', props: { variant: 'assist', primary: 'AST', caption: 'Assist' } },
    { label: 'Tegenstander', props: { variant: 'opponent', primary: '+2', caption: 'Uit-team' } },
  ],
  GameControls: [
    { label: 'Normaal', props: { expertMode: false } },
    { label: 'Expert', props: { expertMode: true } },
  ],
  PlayerButton: [
    { label: 'Tegel', props: { variant: 'tile', selected: false } },
    { label: 'Geselecteerd', props: { variant: 'tile', selected: true } },
    { label: 'Foutlimiet', props: { variant: 'tile', foulCount: 5 } },
    { label: 'Rij', props: { variant: 'row', selected: false } },
  ],
  PlayerSelectionList: [
    { label: 'Enkele selectie', props: { selectedIds: [players[0]!.id], maxSelections: 1 } },
    { label: 'Meerdere spelers', props: { selectedIds: [players[0]!.id, players[2]!.id], maxSelections: 5 } },
  ],
  PlayerPickerStep: [
    { label: 'Speler', props: { step: 'player' } },
    { label: 'Assist', props: { step: 'assist' } },
    { label: 'Rebound', props: { step: 'rebound' } },
    { label: 'Schotlocatie', props: { step: 'location' } },
    { label: 'Overtreding', props: { step: 'foulType', action: { type: 'foul', value: 0 } } },
    { label: 'Balverlies', props: { step: 'turnoverType', action: { type: 'turnover', value: 0 } } },
  ],
  ScheduleGameCard: [
    { label: 'Open', props: { mode: 'open', live: false, clickable: true } },
    { label: 'Aankomend', props: { mode: 'upcoming', live: false } },
    { label: 'Live', props: { mode: 'open', live: true, liveLabel: 'LIVE' } },
    { label: 'Uitslag', props: { mode: 'history', live: false } },
    { label: 'Uitgeschakeld', props: { mode: 'upcoming', clickable: true, disabled: true } },
  ],
  Scoreboard: [
    { label: 'Actief', props: { gameStarted: true, matchFinished: false, period: 2 } },
    {
      label: 'Jeugd · 8 periodes',
      props: {
        youth: true,
        gameStarted: true,
        matchFinished: false,
        period: 8,
        periodScores: getPeriodScores({ ...game, period: 8 }),
      },
    },
    {
      label: 'Senior · 4 kwarten',
      props: {
        youth: false,
        gameStarted: true,
        matchFinished: false,
        period: 4,
        periodScores: getPeriodScores({ ...game, period: 4 }),
      },
    },
    { label: 'Nog niet gestart', props: { gameStarted: false, matchFinished: false, period: undefined } },
    { label: 'Afgelopen', props: { gameStarted: false, matchFinished: true, period: 4 } },
    { label: 'Alleen-lezen', props: { readOnly: true, gameStarted: true } },
  ],
  ShotLocationPicker: [
    { label: 'Aanvalskant', props: { location: { area: 'opponent', x: 55, y: 35 } } },
    { label: 'Backcourt', props: { location: { area: 'own' } } },
    { label: 'Niet gekozen', props: { location: null } },
  ],
  StatusBadge: [
    { label: 'Open', props: { status: 'open' }, slot: 'Open' },
    { label: 'Live', props: { status: 'live' }, slot: 'Live' },
    { label: 'In review', props: { status: 'in_review' }, slot: 'In review' },
    { label: 'Afgelopen', props: { status: 'final' }, slot: 'Afgelopen' },
    { label: 'Gesloten', props: { status: 'closed' }, slot: 'Gesloten' },
  ],
  TeamSelectionGrid: [
    { label: 'Catalogus', props: { variant: 'catalog', selected: ['x12'] } },
    { label: 'Favorieten', props: { variant: 'favorite', selected: ['x12', 'u16'] } },
    { label: 'Uitgeschakeld', props: { variant: 'catalog', disabled: true } },
  ],
}

function componentGroup(path: string) {
  if (path.startsWith('../ui/')) return 'UI bouwstenen'
  if (path.startsWith('../pages/')) return "Pagina's"
  if (path.startsWith('../features/match/')) return 'Wedstrijdregistratie'
  if (path.startsWith('../features/schedule/')) return 'Programma & agenda'
  if (path.startsWith('../features/team-setup/')) return 'Teams & opstellingen'
  if (path.startsWith('../features/statistics/')) return 'Statistieken'
  if (path.startsWith('../features/profile/')) return 'Profiel'
  return 'Overig'
}

const componentItems = computed<CatalogItem[]>(() =>
  Object.entries(modules)
    .filter(([path]) => !path.endsWith('/DevComponentPage.vue'))
    .map(([path, component]) => ({
      name: path.split('/').pop()!.replace('.vue', ''),
      path: `src/${path.replace('../', '')}`,
      group: componentGroup(path),
      component,
      source: sources[path] ?? '',
    }))
    .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name)),
)

const query = ref('')
const requestedComponent = new URLSearchParams(window.location.search).get('component')
const selectedName = ref(
  componentItems.value.some(({ name }) => name === requestedComponent) ? requestedComponent! : 'AppButton',
)
const activeSceneIndex = ref(0)
const previewError = ref('')

const filteredItems = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return needle
    ? componentItems.value.filter((item) => `${item.name} ${item.group}`.toLowerCase().includes(needle))
    : componentItems.value
})
const groupOrder = [
  'UI bouwstenen',
  "Pagina's",
  'Programma & agenda',
  'Wedstrijdregistratie',
  'Teams & opstellingen',
  'Statistieken',
  'Profiel',
]
const groupPaths: Record<string, string> = {
  'UI bouwstenen': 'src/ui',
  "Pagina's": 'src/pages',
  'Programma & agenda': 'src/features/schedule',
  Wedstrijdregistratie: 'src/features/match',
  'Teams & opstellingen': 'src/features/team-setup',
  Statistieken: 'src/features/statistics',
  Profiel: 'src/features/profile',
}
const groups = computed(() =>
  groupOrder
    .map((name) => ({
      name,
      path: groupPaths[name],
      items: filteredItems.value.filter((item) => item.group === name),
    }))
    .filter((group) => group.items.length),
)
const selected = computed(
  () => componentItems.value.find((item) => item.name === selectedName.value) ?? componentItems.value[0]!,
)
const scoringPreview = computed(() =>
  ['Scoreboard', 'GameControls', 'ActivityPanel', 'GameActionButton'].includes(selected.value.name),
)
const narrowScoringPreview = computed(() => ['GameControls', 'ActivityPanel'].includes(selected.value.name))
const selectedScenes = computed(() => scenes[selected.value.name] ?? [{ label: 'Standaard' }])
const activeScene = computed(
  () => selectedScenes.value[Math.min(activeSceneIndex.value, selectedScenes.value.length - 1)]!,
)
const previewProps = computed(() => ({
  ...(baseProps[selected.value.name] ?? {}),
  ...(activeScene.value.props ?? {}),
}))
const previewSlot = computed(() => activeScene.value.slot ?? slots[selected.value.name] ?? '')

const importGraph = computed(() => {
  const graph = new Map<string, string[]>()
  for (const item of componentItems.value) {
    const imports = [...item.source.matchAll(/import\s+(?:[^'"]+\s+from\s+)?['"](.+\.vue)['"]/g)].map((match) =>
      match[1]!.split('/').pop()!.replace('.vue', ''),
    )
    graph.set(item.name, imports)
  }
  return graph
})

const pageLabels: Record<string, string> = {
  UpcomingGamesPage: 'Wedstrijden',
  PracticePage: 'Oefenwedstrijden',
  StatisticsPage: 'Statistieken',
  LiveMatchPage: 'Live wedstrijd',
  MatchViewerPage: 'Wedstrijd bekijken',
}
const pageSeeds = computed(() => [
  ...componentItems.value
    .filter((item) => item.group === "Pagina's")
    .map((item) => ({ label: pageLabels[item.name] ?? item.name, name: item.name })),
  { label: 'Wedstrijd scoren', name: 'Scoreboard' },
  { label: 'Wedstrijd scoren', name: 'GameControls' },
  { label: 'Wedstrijd scoren', name: 'ActivityPanel' },
  { label: 'Team instellen', name: 'TeamSetupDialog' },
  { label: 'Opstelling', name: 'LineupDialog' },
  { label: 'Actie registreren', name: 'PlayerPickerDialog' },
  { label: 'Afsluiten', name: 'ThankYouOverlay' },
  { label: 'Profiel', name: 'UserProfileDialog' },
])

function containsComponent(seed: string, target: string, visited = new Set<string>()): boolean {
  if (seed === target) return true
  if (visited.has(seed)) return false
  visited.add(seed)
  return (importGraph.value.get(seed) ?? []).some((child) => containsComponent(child, target, visited))
}

const usedOnPages = computed(() => [
  ...new Set(
    pageSeeds.value.filter((page) => containsComponent(page.name, selected.value.name)).map((page) => page.label),
  ),
])

const PreviewRenderer = defineComponent({
  props: {
    component: { type: Object as () => Component, required: true },
    componentProps: { type: Object as () => Record<string, unknown>, required: true },
    text: { type: String, default: '' },
  },
  setup(props) {
    return () => h(props.component, props.componentProps, props.text ? () => props.text : undefined)
  },
})

onErrorCaptured((error) => {
  previewError.value = error instanceof Error ? error.message : String(error)
  return false
})

watch(selectedName, () => {
  activeSceneIndex.value = 0
  previewError.value = ''
})
watch(activeSceneIndex, () => {
  previewError.value = ''
})
function selectComponent(name: string) {
  selectedName.value = name
  const url = new URL(window.location.href)
  url.searchParams.set('component', name)
  window.history.replaceState(null, '', url)
}
</script>

<template>
  <div class="min-h-screen bg-page font-sans text-ink">
    <header
      class="flex min-h-[72px] items-center justify-between gap-4 border-b border-line bg-panel px-7 max-[760px]:flex-wrap max-[760px]:px-4 max-[760px]:py-3"
    >
      <div class="flex items-center gap-3">
        <span class="grid size-9 place-items-center rounded-[10px] bg-orange font-display text-sm font-bold text-white"
          >W</span
        >
        <div>
          <p class="m-0 font-display text-[15px] font-bold">Watchtower componenten</p>
          <p class="m-0 text-[11px] text-muted">Ontwikkelomgeving · {{ componentItems.length }} componenten</p>
        </div>
      </div>
      <nav class="flex items-center gap-2 max-[760px]:w-full" aria-label="Ontwikkelnavigatie">
        <a
          class="rounded-md border border-orange bg-[color-mix(in_srgb,var(--orange)_14%,var(--panel))] px-3 py-2 text-xs font-bold text-[#ffad86] no-underline max-[760px]:flex-1 max-[760px]:text-center"
          href="./dev"
          aria-current="page"
          >Componenten</a
        >
        <a
          class="rounded-md border border-line px-3 py-2 text-xs font-bold text-ink no-underline hover:bg-page max-[760px]:flex-1 max-[760px]:text-center"
          href="./style"
          >Stijlgids</a
        >
        <a
          class="rounded-md border border-line px-3 py-2 text-xs font-bold text-ink no-underline hover:bg-page max-[760px]:flex-1 max-[760px]:text-center"
          href="./"
          >Naar de app</a
        >
      </nav>
    </header>

    <div class="grid min-h-[calc(100vh-72px)] grid-cols-[280px_minmax(0,1fr)] max-[900px]:block">
      <aside
        class="sticky top-0 h-[calc(100vh-72px)] overflow-y-auto border-r border-line bg-panel p-4 max-[900px]:static max-[900px]:h-auto max-[900px]:max-h-[310px] max-[900px]:overflow-y-auto max-[900px]:border-r-0 max-[900px]:border-b"
      >
        <label class="relative block">
          <span class="sr-only">Zoek component</span>
          <input
            v-model="query"
            class="h-10 w-full rounded-lg border border-line bg-page px-3 text-xs text-ink outline-none focus:border-orange"
            type="search"
            placeholder="Zoek een component…"
          />
        </label>
        <nav
          class="mt-5 max-[900px]:grid max-[900px]:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] max-[900px]:gap-x-4"
          aria-label="Componentcatalogus"
        >
          <section v-for="group in groups" :key="group.name" class="mb-5">
            <div class="mb-2 px-2">
              <h2 class="m-0 text-[10px] font-bold tracking-[0.12em] text-muted uppercase">{{ group.name }}</h2>
              <code class="mt-0.5 block text-[9px] font-normal normal-case text-muted opacity-70">{{
                group.path
              }}</code>
            </div>
            <button
              v-for="item in group.items"
              :key="item.name"
              type="button"
              class="flex w-full items-center justify-between rounded-lg border-0 px-2.5 py-2 text-left text-xs font-semibold text-muted hover:bg-page hover:text-ink"
              :class="{ 'bg-[#38251f] text-[#ffad86]': selected.name === item.name }"
              @click="selectComponent(item.name)"
            >
              <span class="truncate">{{ item.name }}</span>
              <span class="ml-2 text-[10px] opacity-45">›</span>
            </button>
          </section>
          <p v-if="!filteredItems.length" class="px-2 text-xs text-muted">Geen componenten gevonden.</p>
        </nav>
      </aside>

      <main class="min-w-0 p-7 max-[900px]:p-4">
        <section class="mx-auto max-w-[1260px]">
          <div class="flex items-start justify-between gap-6 max-[1100px]:flex-col">
            <div>
              <p class="eyebrow">Component preview</p>
              <h1 class="m-0 font-display text-[30px] break-all">{{ selected.name }}</h1>
              <div class="mt-1 flex flex-wrap items-center gap-2">
                <span class="rounded bg-panel px-2 py-0.5 text-[10px] font-bold text-muted">{{ selected.group }}</span>
                <code class="text-[11px] break-all text-muted">{{ selected.path }}</code>
              </div>
            </div>
            <div class="max-w-full rounded-lg border border-line bg-panel px-4 py-3 max-[1100px]:w-full">
              <p class="mb-2 text-[10px] font-bold tracking-[0.1em] text-muted uppercase">Zichtbaar op</p>
              <div class="flex max-w-[520px] flex-wrap justify-end gap-1.5 max-[1100px]:justify-start">
                <span
                  v-for="page in usedOnPages"
                  :key="page"
                  class="rounded-full bg-page px-2.5 py-1 text-[11px] font-semibold text-ink"
                  >{{ page }}</span
                >
                <span v-if="!usedOnPages.length" class="text-xs text-muted">Geen pagina gekoppeld</span>
              </div>
            </div>
          </div>

          <div
            v-if="selectedScenes.length > 1"
            class="mt-6 flex flex-wrap items-center gap-1 rounded-lg border border-line bg-panel p-1"
          >
            <span class="px-2 text-[10px] font-bold tracking-[0.08em] text-muted uppercase">Status</span>
            <button
              v-for="(scene, index) in selectedScenes"
              :key="scene.label"
              type="button"
              class="rounded-md border-0 px-3 py-2 text-xs font-bold text-muted hover:bg-page"
              :class="{ 'bg-orange text-white hover:bg-orange': activeSceneIndex === index }"
              @click="activeSceneIndex = index"
            >
              {{ scene.label }}
            </button>
          </div>

          <section
            class="mt-6 overflow-hidden rounded-xl border border-line bg-[#111318] shadow-[0_14px_40px_rgba(0,0,0,0.18)]"
          >
            <div class="flex h-10 items-center justify-between border-b border-line bg-panel px-4">
              <span class="text-[10px] font-bold tracking-[0.08em] text-muted uppercase">Live preview</span>
              <span class="text-[10px] text-muted">{{ activeScene.label }}</span>
            </div>
            <div
              class="relative grid min-h-[440px] place-items-center overflow-auto p-10 [transform:translateZ(0)] max-[700px]:min-h-[360px] max-[700px]:p-4"
            >
              <div
                class="relative mx-auto grid min-h-[300px] w-full max-w-[920px] place-items-center rounded-xl bg-page p-7 shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-[700px]:min-h-[260px] max-[700px]:p-4 [&.scoring-live]:min-h-0 [&.scoring-live]:w-[768px] [&.scoring-live]:max-w-none [&.scoring-live]:rounded-none [&.scoring-live]:bg-page [&.scoring-live]:p-0 [&.scoring-live]:shadow-none [&.scoring-live.dev-action-preview]:w-[738px] [&_.team-setup-dialog]:max-h-[620px] [&_.thanks-overlay]:absolute [&_.thanks-overlay]:min-h-[300px] [&_[class*='backdrop']]:absolute [&_[class*='backdrop']]:min-h-[300px] [&_[class*='backdrop']]:p-[18px]"
                :class="{ 'app-shell scoring-live': scoringPreview, 'dev-action-preview': narrowScoringPreview }"
              >
                <p
                  v-if="previewError"
                  class="rounded-lg border border-[#f0c5ad] bg-[#fff8f4] p-4 text-xs text-[#a34320]"
                >
                  Previewfout: {{ previewError }}
                </p>
                <PreviewRenderer
                  v-else
                  :key="`${selected.name}-${activeSceneIndex}`"
                  :component="selected.component"
                  :component-props="previewProps"
                  :text="previewSlot"
                />
              </div>
            </div>
          </section>

          <div
            class="mt-5 flex items-center justify-between gap-4 rounded-xl border border-line bg-panel px-4 py-3 max-[700px]:items-start max-[700px]:flex-col"
          >
            <div>
              <p class="m-0 text-xs font-bold">Toegestaan voor deze preview</p>
              <p class="mt-1 mb-0 text-[11px] text-muted">
                Interacties en formulieren zijn lokaal; er worden geen wijzigingen in de app uitgevoerd.
              </p>
            </div>
            <span class="rounded-full border border-line bg-page px-2.5 py-1 text-[10px] font-bold text-muted"
              >Desktop 1440+</span
            >
          </div>
        </section>
      </main>
    </div>
  </div>
</template>
