import { reportError, reportWarning } from './logger'
import { getSupabaseClient } from './supabaseClient'
import { localDateKey, type ScheduleGame, type ScheduleKind } from '../domain/schedule'
import { scenarioSchedule } from './serverScenario'
import { devNow } from './devClock'

const apiBaseUrl = 'https://api.foys.io/competition/public-api/v1'
const organisationId = 'F7729CA8-4E22-4AE3-BEDE-6E36C2F507EB'

type ScheduleRow = {
  id: string
  kind: ScheduleKind
  match_date: string
  start_time: string
  home_team: string
  away_team: string
  home_score: number | null
  away_score: number | null
  status: string
  venue: string
  latitude?: number | null
  longitude?: number | null
  home_club: string | null
  away_club: string | null
  home_logo_url: string | null
  away_logo_url: string | null
  home_position: number | null
  away_position: number | null
}

type FoysMatch = {
  id?: string | number | null
  date?: unknown
  startTime?: unknown
  homeTeamName?: unknown
  awayTeamName?: unknown
  homeScore?: unknown
  awayScore?: unknown
  status?: unknown
  accommodationName?: unknown
  address?: {
    latitude?: unknown
    longitude?: unknown
  }
  homeOrganisation?: { name?: unknown }
  awayOrganisation?: { name?: unknown }
  homeLogoUrl?: unknown
  awayLogoUrl?: unknown
}

function parseFoysScore(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function optionalText(value: unknown, max = 500) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

function coordinate(value: unknown, maximum: number) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maximum ? value : null
}

function matchingScheduleGame(
  schedule: ScheduleGame[],
  id: string,
  date: string,
  startTime: string,
  homeTeam: string,
  awayTeam: string,
) {
  return (
    schedule.find((game) => game.id === id) ??
    schedule.find(
      (game) =>
        game.date === date && game.startTime === startTime && game.homeTeam === homeTeam && game.awayTeam === awayTeam,
    )
  )
}

export function mergeLiveFoysGames(schedule: ScheduleGame[], payload: unknown, today: string): ScheduleGame[] {
  if (!payload || typeof payload !== 'object' || !('items' in payload) || !Array.isArray(payload.items)) {
    throw new Error('The live FOYS schedule returned invalid data.')
  }
  const merged = new Map(schedule.map((game) => [game.id, game]))
  for (const value of payload.items as FoysMatch[]) {
    const date = typeof value.date === 'string' ? value.date.slice(0, 10) : ''
    const startTime = typeof value.startTime === 'string' ? value.startTime.slice(0, 5) : ''
    const homeTeam = optionalText(value.homeTeamName, 60)
    const awayTeam = optionalText(value.awayTeamName, 60)
    if (date !== today || !homeTeam || !awayTeam || !/^\d{2}:\d{2}$/.test(startTime)) continue
    const id =
      value.id === null || value.id === undefined ? `${date}-${startTime}-${homeTeam}-${awayTeam}` : String(value.id)
    const current = matchingScheduleGame(schedule, id, date, startTime, homeTeam, awayTeam)
    const scheduleId = current?.id ?? id
    const status = optionalText(value.status, 60) ?? ''
    const terminal = ['final', 'cancelled'].includes(status.toLowerCase())
    const homeScore = parseFoysScore(value.homeScore)
    const awayScore = parseFoysScore(value.awayScore)
    merged.set(scheduleId, {
      ...current,
      id: scheduleId,
      kind:
        terminal || status.toLowerCase() === 'live' || homeScore !== null || awayScore !== null ? 'result' : 'program',
      date,
      startTime,
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      status,
      venue: optionalText(value.accommodationName, 120) ?? current?.venue ?? '',
      latitude: coordinate(value.address?.latitude, 90) ?? current?.latitude ?? null,
      longitude: coordinate(value.address?.longitude, 180) ?? current?.longitude ?? null,
      homeClub: optionalText(value.homeOrganisation?.name, 60) ?? current?.homeClub ?? null,
      awayClub: optionalText(value.awayOrganisation?.name, 60) ?? current?.awayClub ?? null,
      homeLogoUrl: optionalText(value.homeLogoUrl) ?? current?.homeLogoUrl ?? null,
      awayLogoUrl: optionalText(value.awayLogoUrl) ?? current?.awayLogoUrl ?? null,
    })
  }
  return [...merged.values()].sort(
    (left, right) => left.date.localeCompare(right.date) || left.startTime.localeCompare(right.startTime),
  )
}

async function loadLiveFoysGames(today: string) {
  const params = new URLSearchParams({
    organisationId,
    startDate: today,
    endDate: today,
    maxResultCount: '100',
  })
  const response = await fetch(`${apiBaseUrl}/matches?${params}`)
  if (!response.ok) throw new Error(`The live FOYS schedule request failed (${response.status}).`)
  return await response.json()
}

export async function loadSchedule(now = new Date(devNow())): Promise<ScheduleGame[]> {
  const simulated = scenarioSchedule()
  if (simulated) return simulated
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client
    .from('zoebas_schedule')
    .select(
      'id, kind, match_date, start_time, home_team, away_team, home_score, away_score, status, venue, home_club, away_club, home_logo_url, away_logo_url, home_position, away_position',
    )
    .order('match_date', { ascending: true })
    .order('start_time', { ascending: true })
    .limit(1000)
  if (error) throw error
  const { data: locationData, error: locationError } = await client
    .from('zoebas_schedule')
    .select('id, latitude, longitude')
  if (locationError) {
    reportWarning('The match location migration is not installed; match coordinates are unavailable.', locationError)
  }
  const locations = new Map(
    (locationError
      ? []
      : ((locationData ?? []) as { id: string; latitude: number | null; longitude: number | null }[])
    ).map((row) => [row.id, row]),
  )
  const { data: statsData, error: statsError } = await client.rpc('scheduled_games_with_stats')
  if (statsError) reportError('Failed to load which games have statistics.', statsError)
  const withStats = new Set<string>(statsError ? [] : ((statsData as string[] | null) ?? []))
  const schedule = (data as ScheduleRow[]).map((row) => ({
    id: row.id,
    kind: row.kind,
    date: row.match_date,
    startTime: row.start_time.slice(0, 5),
    homeTeam: row.home_team,
    awayTeam: row.away_team,
    homeScore: row.home_score,
    awayScore: row.away_score,
    status: row.status,
    venue: row.venue,
    latitude: locations.get(row.id)?.latitude ?? null,
    longitude: locations.get(row.id)?.longitude ?? null,
    homeClub: row.home_club,
    awayClub: row.away_club,
    homeLogoUrl: row.home_logo_url,
    awayLogoUrl: row.away_logo_url,
    homePosition: row.home_position,
    awayPosition: row.away_position,
    hasStats: withStats.has(row.id),
  }))
  try {
    const today = localDateKey(now)
    return mergeLiveFoysGames(schedule, await loadLiveFoysGames(today), today)
  } catch (error) {
    reportWarning('Failed to refresh today’s official live scores.', error)
    return schedule
  }
}
