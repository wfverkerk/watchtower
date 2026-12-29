export const apiBaseUrl = 'https://api.foys.io/competition/public-api/v1'
export const organisationId = 'F7729CA8-4E22-4AE3-BEDE-6E36C2F507EB'

const federationId = '52CFA65E-9782-4A81-AB35-E2F981FCB7A9'
const pageSize = 100
const timeZone = 'Europe/Amsterdam'

export const foysHeaders = { 'X-FederationId': federationId, 'User-Agent': 'Mozilla/5.0' }

export type Kind = 'program' | 'result'

export type Row = {
  id: string
  kind: Kind
  match_date: string
  start_time: string
  home_team: string
  away_team: string
  home_score: number | null
  away_score: number | null
  status: string
  venue: string
  latitude: number | null
  longitude: number | null
  home_club: string | null
  away_club: string | null
  home_club_id: string | null
  away_club_id: string | null
  home_logo_url: string | null
  away_logo_url: string | null
  competition_id: number
  home_team_guid: string | null
  away_team_guid: string | null
  synced_at: string
}

function optionalText(value: unknown, max: number) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

function optionalUrl(value: unknown) {
  return typeof value === 'string' && /^https:\/\//.test(value) ? value.slice(0, 500) : null
}

function optionalGuid(value: unknown) {
  return typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value) ? value.toLowerCase() : null
}

function coordinate(value: unknown, maximum: number) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maximum ? value : null
}

function competitionId(value: unknown) {
  if (!value || typeof value !== 'object' || !('id' in value)) return null
  return typeof value.id === 'number' && Number.isInteger(value.id) ? value.id : null
}

export function localDate(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function seasonStart(now: Date) {
  const [year, month] = localDate(now).split('-').map(Number)
  return `${month >= 7 ? year : year - 1}-07-01`
}

export function toRow(kind: Kind, value: Record<string, unknown>, syncedAt: string): Row | null {
  const date = typeof value.date === 'string' ? value.date.slice(0, 10) : ''
  const time = typeof value.startTime === 'string' ? value.startTime.slice(0, 5) : ''
  const home = typeof value.homeTeamName === 'string' ? value.homeTeamName.trim() : ''
  const away = typeof value.awayTeamName === 'string' ? value.awayTeamName.trim() : ''
  const sourceCompetitionId = competitionId(value.competition)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^\d{2}:\d{2}$/.test(time) ||
    !home ||
    !away ||
    sourceCompetitionId === null
  ) {
    return null
  }
  const id = value.id !== undefined && value.id !== null ? String(value.id) : `${kind}-${date}-${time}-${home}-${away}`
  const score = (input: unknown) => (typeof input === 'number' && Number.isInteger(input) ? input : null)
  return {
    id,
    kind,
    match_date: date,
    start_time: `${time}:00`,
    home_team: home.slice(0, 60),
    away_team: away.slice(0, 60),
    home_score: score(value.homeScore),
    away_score: score(value.awayScore),
    status: typeof value.status === 'string' ? value.status : '',
    venue: typeof value.accommodationName === 'string' ? value.accommodationName : '',
    latitude: coordinate((value.address as { latitude?: unknown } | undefined)?.latitude, 90),
    longitude: coordinate((value.address as { longitude?: unknown } | undefined)?.longitude, 180),
    home_club: optionalText((value.homeOrganisation as { name?: unknown } | undefined)?.name, 60),
    away_club: optionalText((value.awayOrganisation as { name?: unknown } | undefined)?.name, 60),
    home_club_id: optionalGuid((value.homeOrganisation as { id?: unknown } | undefined)?.id),
    away_club_id: optionalGuid((value.awayOrganisation as { id?: unknown } | undefined)?.id),
    home_logo_url: optionalUrl(value.homeLogoUrl),
    away_logo_url: optionalUrl(value.awayLogoUrl),
    competition_id: sourceCompetitionId,
    home_team_guid: optionalGuid(value.homeTeamGuid),
    away_team_guid: optionalGuid(value.awayTeamGuid),
    synced_at: syncedAt,
  }
}

export async function fetchRange(kind: Kind, now: Date, syncedAt: string): Promise<Row[]> {
  const rows: Row[] = []
  for (let skipCount = 0; ; skipCount += pageSize) {
    const params = new URLSearchParams({
      organisationId,
      skipCount: String(skipCount),
      maxResultCount: String(pageSize),
      sorting: kind === 'program' ? 'date asc, startTime asc' : 'date desc, startTime desc',
      startDate: kind === 'program' ? localDate(now) : seasonStart(now),
      ...(kind === 'result' ? { endDate: localDate(now) } : {}),
    })
    const response = await fetch(`${apiBaseUrl}/matches?${params}`, { headers: foysHeaders })
    if (!response.ok) throw new Error(`Foys ${kind} request failed (${response.status}).`)
    const payload = (await response.json()) as { items?: Record<string, unknown>[] }
    const items = Array.isArray(payload.items) ? payload.items : []
    for (const item of items) {
      const row = toRow(kind, item, syncedAt)
      if (row) rows.push(row)
    }
    if (items.length < pageSize) break
  }
  return rows
}
