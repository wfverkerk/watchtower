import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { apiBaseUrl, fetchRange, foysHeaders, localDate, type Row } from './foys.ts'

const timeZone = 'Europe/Amsterdam'

type PoolTeam = { teamGuid: string; position: number }

// Converts a local Amsterdam date and time to an instant, so the start can be compared with now.
function amsterdamStart(date: string, time: string) {
  const naive = Date.parse(`${date}T${time.slice(0, 5)}:00Z`)
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(naive)).map((part) => [part.type, Number(part.value)]))
  const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - naive
  return new Date(naive - offset)
}

async function foysJson<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBaseUrl}/${path}`, { headers: foysHeaders })
  if (!response.ok) throw new Error(`Foys ${path} request failed (${response.status}).`)
  return await response.json() as T
}

// Current position of every team in the competition, read from all of its pools.
async function competitionPositions(competitionId: number) {
  const competition = await foysJson<{ pools?: { id: number }[] }>(`competitions/${competitionId}`)
  const positions = new Map<string, number>()
  for (const pool of competition.pools ?? []) {
    const teams = await foysJson<PoolTeam[]>(`competitions/${competitionId}/pools/${pool.id}/teams`)
    for (const team of teams) {
      if (typeof team.teamGuid === 'string' && Number.isInteger(team.position)) {
        positions.set(team.teamGuid.toLowerCase(), team.position)
      }
    }
  }
  return positions
}

// The Monday (Amsterdam date) that starts the week of the given instant.
function weekMonday(now: Date) {
  const [year, month, day] = localDate(now).split('-').map(Number)
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return addDays(localDate(now), -((dayOfWeek + 6) % 7))
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

// The position of every team is taken once per week, on the first refresh of that week (Monday), for all games
// of that week that have not started yet. The stored position_week keeps the later refreshes from changing it.
async function refreshStandings(supabase: SupabaseClient, now: Date) {
  const monday = weekMonday(now)
  const sunday = addDays(monday, 6)
  const { data, error } = await supabase.from('zoebas_schedule')
    .select('id, competition_id, match_date, start_time, home_team_guid, away_team_guid, position_week')
    .eq('kind', 'program')
    .not('competition_id', 'is', null)
    .gte('match_date', monday)
    .lte('match_date', sunday)
  if (error) throw new Error(error.message)
  const upcoming = (data ?? []).filter((game) => game.position_week !== monday
    && amsterdamStart(game.match_date, game.start_time) > now)
  const byCompetition = new Map<number, typeof upcoming>()
  for (const game of upcoming) {
    byCompetition.set(game.competition_id, [...(byCompetition.get(game.competition_id) ?? []), game])
  }

  let updated = 0
  for (const [competitionId, games] of byCompetition) {
    let positions: Map<string, number>
    try {
      positions = await competitionPositions(competitionId)
    } catch (reason) {
      console.error(`Standings for competition ${competitionId} could not be read.`, reason)
      continue
    }
    for (const game of games) {
      const change: { home_position?: number; away_position?: number; position_week: string } = { position_week: monday }
      const home = game.home_team_guid ? positions.get(game.home_team_guid) : undefined
      const away = game.away_team_guid ? positions.get(game.away_team_guid) : undefined
      if (home !== undefined) change.home_position = home
      if (away !== undefined) change.away_position = away
      const { error: updateError } = await supabase.from('zoebas_schedule').update(change).eq('id', game.id)
      if (updateError) throw new Error(updateError.message)
      updated += 1
    }
  }
  return updated
}

function normalizeClubName(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim()
}

async function syncOpponentClubs(supabase: SupabaseClient, rows: Row[]) {
  const { data, error } = await supabase
    .from('opponent_teams')
    .select('id,name,source_organisation_id,source_logo_url')
  if (error) throw new Error(`Opponent club catalog could not be loaded: ${error.message}`)

  type ExistingClub = {
    id: string
    name: string
    source_organisation_id: string | null
    source_logo_url: string | null
  }
  const existing = (data ?? []) as ExistingClub[]
  const byName = new Map(existing.map((club) => [normalizeClubName(club.name), club]))
  const byOrganisation = new Map(
    existing
      .filter((club) => club.source_organisation_id !== null)
      .map((club) => [club.source_organisation_id!, club]),
  )
  const incoming = new Map<string, { name: string; sourceOrganisationId: string | null; sourceLogoUrl: string | null }>()

  for (const row of rows) {
    for (const [name, sourceOrganisationId, sourceLogoUrl] of [
      [row.home_club, row.home_club_id, row.home_logo_url],
      [row.away_club, row.away_club_id, row.away_logo_url],
    ] as const) {
      if (!name || normalizeClubName(name) === 'zoebas') continue
      const key = sourceOrganisationId ?? normalizeClubName(name)
      const previous = incoming.get(key)
      if (!previous || (!previous.sourceLogoUrl && sourceLogoUrl)) {
        incoming.set(key, { name, sourceOrganisationId, sourceLogoUrl })
      }
    }
  }

  let changed = 0
  for (const club of incoming.values()) {
    const found =
      (club.sourceOrganisationId ? byOrganisation.get(club.sourceOrganisationId) : undefined) ??
      byName.get(normalizeClubName(club.name))
    if (!found) {
      const { data: created, error: insertError } = await supabase
        .from('opponent_teams')
        .insert({
          name: club.name,
          source_organisation_id: club.sourceOrganisationId,
          source_logo_url: club.sourceLogoUrl,
        })
        .select('id,name,source_organisation_id,source_logo_url')
        .single()
      if (insertError) throw new Error(`Opponent club ${club.name} could not be added: ${insertError.message}`)
      const item = created as ExistingClub
      existing.push(item)
      byName.set(normalizeClubName(item.name), item)
      if (item.source_organisation_id) byOrganisation.set(item.source_organisation_id, item)
      changed += 1
      continue
    }

    const sourceOrganisationId = club.sourceOrganisationId ?? found.source_organisation_id
    const sourceLogoUrl = club.sourceLogoUrl ?? found.source_logo_url
    if (
      sourceOrganisationId !== found.source_organisation_id ||
      sourceLogoUrl !== found.source_logo_url
    ) {
      const { error: updateError } = await supabase
        .from('opponent_teams')
        .update({ source_organisation_id: sourceOrganisationId, source_logo_url: sourceLogoUrl })
        .eq('id', found.id)
      if (updateError) throw new Error(`Opponent club ${club.name} could not be updated: ${updateError.message}`)
      found.source_organisation_id = sourceOrganisationId
      found.source_logo_url = sourceLogoUrl
      if (sourceOrganisationId) byOrganisation.set(sourceOrganisationId, found)
      changed += 1
    }
  }
  return changed
}

Deno.serve(async (request) => {
  const secret = Deno.env.get('SYNC_SECRET') ?? ''
  if (!secret || request.headers.get('Authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const now = new Date()
  if (new URL(request.url).searchParams.get('mode') === 'standings') {
    try {
      return Response.json({ standings: await refreshStandings(supabase, now) })
    } catch (reason) {
      return new Response(reason instanceof Error ? reason.message : 'Standings refresh failed.', { status: 502 })
    }
  }

  const syncedAt = now.toISOString()
  const rows = new Map<string, Row>()
  try {
    // The result feed is authoritative for live scores and final status when a game appears in both feeds.
    for (const kind of ['program', 'result'] as const) {
      for (const row of await fetchRange(kind, now, syncedAt)) {
        rows.set(row.id, row)
      }
    }
  } catch (reason) {
    return new Response(reason instanceof Error ? reason.message : 'Sync failed.', { status: 502 })
  }

  const { error } = await supabase.from('zoebas_schedule').upsert([...rows.values()], { onConflict: 'id' })
  if (error) return new Response(error.message, { status: 500 })
  let clubsSynced = 0
  try {
    clubsSynced = await syncOpponentClubs(supabase, [...rows.values()])
  } catch (reason) {
    return new Response(reason instanceof Error ? reason.message : 'Opponent club sync failed.', { status: 500 })
  }
  try {
    await refreshStandings(supabase, now)
  } catch (reason) {
    console.error('Standings refresh failed after the schedule sync.', reason)
  }
  return Response.json({ synced: rows.size, clubsSynced })
})
