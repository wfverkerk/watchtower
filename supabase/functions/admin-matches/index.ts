import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

type AdminRequest = {
  action?: unknown
  password?: unknown
  matchId?: unknown
  clubId?: unknown
  prettyName?: unknown
  enabled?: unknown
  maxDistanceMetres?: unknown
  expertMode?: unknown
  days?: unknown
}

type MatchRow = {
  id: string
  owner_id: string
  session_starts_at: string
  created_at: string
  session_close_requested_at: string | null
  session_closed_at: string | null
  review_status: string | null
  live_tracker_id: string | null
  game_data: {
    teams?: { id?: string; name?: string; color?: string }[]
  }
}

type EventRow = {
  id: string
  match_id: string
  action_id: string
  tracker_name: string
  event_type: 'action_added' | 'action_updated' | 'action_removed'
  action_data: Record<string, unknown>
  occurred_at: string
  sequence_id: number
}

type ClubScheduleRow = {
  home_club: string | null
  away_club: string | null
  home_logo_url: string | null
  away_logo_url: string | null
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders })
}

async function passwordMatches(actual: string, expected: string) {
  const encoder = new TextEncoder()
  const [actualHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(actual)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ])
  const left = new Uint8Array(actualHash)
  const right = new Uint8Array(expectedHash)
  let difference = left.length ^ right.length
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index]
  return difference === 0
}

function isOpenStatus(status: unknown): status is 'open' | 'live' {
  return status === 'open' || status === 'live'
}

async function sessionStatus(supabase: SupabaseClient, matchId: string) {
  const { data, error } = await supabase.rpc('session_status', { p_match_id: matchId })
  if (error) throw new Error(error.message)
  return data
}

function actionScore(match: MatchRow, snapshots: { match_id: string; tracker_id: string; snapshot: unknown }[], teamId: string) {
  const snapshot = snapshots.find((item) => item.match_id === match.id && item.tracker_id === match.live_tracker_id)
  if (!snapshot || typeof snapshot.snapshot !== 'object' || snapshot.snapshot === null || !('actions' in snapshot.snapshot)) return 0
  const actions = (snapshot.snapshot as { actions?: unknown }).actions
  if (!Array.isArray(actions)) return 0
  return actions.reduce((total, action) => {
    if (!action || typeof action !== 'object' || !('type' in action) || action.type !== 'score'
      || !('teamId' in action) || action.teamId !== teamId
      || !('value' in action) || typeof action.value !== 'number') return total
    return total + action.value
  }, 0)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  const configuredPassword = Deno.env.get('ADMIN_PASSWORD') ?? ''
  if (configuredPassword.length < 12) {
    return jsonResponse({ error: 'Admin access is not configured.' }, 503)
  }

  let body: AdminRequest
  try {
    body = await request.json() as AdminRequest
  } catch {
    return jsonResponse({ error: 'Invalid request.' }, 400)
  }
  if (typeof body.password !== 'string' || !await passwordMatches(body.password, configuredPassword)) {
    return jsonResponse({ error: 'Invalid admin password.' }, 401)
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  if (body.action === 'location-policy') {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'match_location_restriction')
      .single()
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse(data.value)
  }

  if (body.action === 'location-policy:update') {
    if (
      typeof body.enabled !== 'boolean' ||
      typeof body.maxDistanceMetres !== 'number' ||
      !Number.isInteger(body.maxDistanceMetres) ||
      body.maxDistanceMetres < 1 ||
      body.maxDistanceMetres > 10_000
    ) {
      return jsonResponse({ error: 'Invalid location policy.' }, 400)
    }
    const value = { enabled: body.enabled, maxDistanceMetres: body.maxDistanceMetres }
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key: 'match_location_restriction', value, updated_at: new Date().toISOString() })
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse(value)
  }

  if (body.action === 'user-defaults') {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'user_defaults')
      .single()
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse(data.value)
  }

  if (body.action === 'user-defaults:update') {
    if (typeof body.expertMode !== 'boolean') {
      return jsonResponse({ error: 'Invalid user defaults.' }, 400)
    }
    const value = { expertMode: body.expertMode }
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key: 'user_defaults', value, updated_at: new Date().toISOString() })
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse(value)
  }

  if (body.action === 'usage-dashboard') {
    const days =
      typeof body.days === 'number' && Number.isInteger(body.days) && body.days >= 1 && body.days <= 90
        ? body.days
        : 30
    const { data, error } = await supabase.rpc('product_usage_dashboard', { p_days: days })
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse(data)
  }

  if (body.action === 'list') {
    const { data, error } = await supabase
      .from('shared_matches')
      .select('id, owner_id, session_starts_at, created_at, session_close_requested_at, session_closed_at, review_status, live_tracker_id, game_data')
      .not('session_starts_at', 'is', null)
      .is('session_close_requested_at', null)
      .is('session_closed_at', null)
      .order('session_starts_at', { ascending: true })
    if (error) return jsonResponse({ error: error.message }, 500)
    const candidates = (data ?? []) as MatchRow[]
    const statuses = new Map<string, unknown>()
    try {
      await Promise.all(candidates.map(async (match) => {
        statuses.set(match.id, await sessionStatus(supabase, match.id))
      }))
    } catch (reason) {
      return jsonResponse({ error: reason instanceof Error ? reason.message : 'Could not load match statuses.' }, 500)
    }
    const matches = candidates.filter((match) => isOpenStatus(statuses.get(match.id)))
    const { data: snapshots, error: snapshotsError } = matches.length
      ? await supabase.from('match_scorer_snapshots').select('match_id, tracker_id, snapshot').in('match_id', matches.map((match) => match.id))
      : { data: [], error: null }
    if (snapshotsError) return jsonResponse({ error: snapshotsError.message }, 500)
    const { data: members, error: membersError } = matches.length
      ? await supabase.from('shared_match_members').select('match_id, user_id, display_name').in('match_id', matches.map((match) => match.id))
      : { data: [], error: null }
    if (membersError) return jsonResponse({ error: membersError.message }, 500)
    const { data: events, error: eventsError } = matches.length
      ? await supabase.from('match_events')
        .select('id, match_id, action_id, tracker_name, event_type, action_data, occurred_at, sequence_id')
        .in('match_id', matches.map((match) => match.id))
        .order('sequence_id', { ascending: false })
      : { data: [], error: null }
    if (eventsError) return jsonResponse({ error: eventsError.message }, 500)
    const latestEvents = new Map<string, EventRow>()
    for (const event of (events ?? []) as EventRow[]) {
      const key = `${event.match_id}:${event.action_id}`
      if (!latestEvents.has(key)) latestEvents.set(key, event)
    }
    return jsonResponse(matches.map((match) => {
      const teams = (match.game_data.teams ?? []).slice(0, 2)
      const home = teams[0]?.id ?? 'home'
      const away = teams[1]?.id ?? 'away'
      const starter = members?.find((member) => member.match_id === match.id && member.user_id === match.owner_id)
      const openEvents = [...latestEvents.values()]
        .filter((event) => event.match_id === match.id && event.event_type !== 'action_removed')
        .map((event) => ({
          id: event.id,
          actionId: event.action_id,
          actionType: typeof event.action_data.type === 'string' ? event.action_data.type : 'unknown',
          trackerName: event.tracker_name,
          occurredAt: event.occurred_at,
          teamName: teams.find((team) => team.id === event.action_data.teamId)?.name ?? '',
          value: typeof event.action_data.value === 'number' ? event.action_data.value : 0,
        }))
        .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
      return {
        id: match.id,
        startsAt: match.session_starts_at,
        createdAt: match.created_at,
        status: statuses.get(match.id),
        startedBy: typeof starter?.display_name === 'string' ? starter.display_name : 'Onbekend',
        teams,
        homeScore: actionScore(match, snapshots ?? [], home),
        awayScore: actionScore(match, snapshots ?? [], away),
        openEvents,
      }
    }))
  }

  if (body.action === 'close' && typeof body.matchId === 'string') {
    const { data: match, error: loadError } = await supabase
      .from('shared_matches')
      .select('id, owner_id, session_starts_at, created_at, session_close_requested_at, session_closed_at, review_status, live_tracker_id, game_data')
      .eq('id', body.matchId)
      .single()
    if (loadError || !match) {
      return jsonResponse({ error: 'Open match not found.' }, 404)
    }
    try {
      if (!isOpenStatus(await sessionStatus(supabase, match.id))) {
        return jsonResponse({ error: 'Open match not found.' }, 404)
      }
    } catch (reason) {
      return jsonResponse({ error: reason instanceof Error ? reason.message : 'Could not load match status.' }, 500)
    }
    const { error } = await supabase
      .from('shared_matches')
      .update({ session_close_requested_at: new Date().toISOString() })
      .eq('id', body.matchId)
      .is('session_close_requested_at', null)
      .is('session_closed_at', null)
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse({ closed: true })
  }

  if (body.action === 'list-clubs') {
    const { data, error } = await supabase
      .from('opponent_teams')
      .select('id,name,pretty_name,logo_file')
      .order('name')
    if (error) return jsonResponse({ error: error.message }, 500)
    return jsonResponse(data ?? [])
  }

  if (body.action === 'club-changes') {
    const now = new Date()
    const amsterdamDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Amsterdam',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    const [year, month] = amsterdamDate.split('-').map(Number)
    const seasonStartYear = month >= 7 ? year : year - 1
    const seasonStart = `${seasonStartYear}-07-01`
    const [scheduleResult, clubsResult] = await Promise.all([
      supabase
        .from('zoebas_schedule')
        .select('home_club,away_club,home_logo_url,away_logo_url')
        .gte('match_date', seasonStart),
      supabase.from('opponent_teams').select('name,logo_file'),
    ])
    if (scheduleResult.error) return jsonResponse({ error: scheduleResult.error.message }, 500)
    if (clubsResult.error) return jsonResponse({ error: clubsResult.error.message }, 500)

    const normalize = (value: string) =>
      value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim()
    const current = new Map<string, { name: string; sourceLogoUrl: string | null }>()
    for (const match of (scheduleResult.data ?? []) as ClubScheduleRow[]) {
      for (const [name, sourceLogoUrl] of [
        [match.home_club, match.home_logo_url],
        [match.away_club, match.away_logo_url],
      ] as const) {
        if (!name || normalize(name) === 'zoebas') continue
        const key = normalize(name)
        const existing = current.get(key)
        if (!existing || (!existing.sourceLogoUrl && sourceLogoUrl)) {
          current.set(key, { name, sourceLogoUrl })
        }
      }
    }
    const catalog = new Map(
      (clubsResult.data ?? []).map((club) => [
        normalize(club.name),
        { name: club.name, sourceLogoUrl: null, logoFile: club.logo_file },
      ]),
    )
    const added = [...current.entries()]
      .filter(([key]) => !catalog.has(key))
      .map(([, club]) => ({ ...club, logoFile: null }))
      .sort((left, right) => left.name.localeCompare(right.name))
    const missingThisSeason = [...catalog.entries()]
      .filter(([key]) => !current.has(key))
      .map(([, club]) => club)
      .sort((left, right) => left.name.localeCompare(right.name))
    return jsonResponse({
      season: `${seasonStartYear}/${String(seasonStartYear + 1).slice(-2)}`,
      added,
      missingThisSeason,
    })
  }

  if (
    body.action === 'update-club' &&
    typeof body.clubId === 'string' &&
    typeof body.prettyName === 'string'
  ) {
    const prettyName = body.prettyName.trim()
    if (prettyName.length > 60) return jsonResponse({ error: 'Pretty name can be at most 60 characters.' }, 400)
    const { data, error } = await supabase
      .from('opponent_teams')
      .update({ pretty_name: prettyName || null })
      .eq('id', body.clubId)
      .select('id,name,pretty_name,logo_file')
      .single()
    if (error) return jsonResponse({ error: error.message }, error.code === 'PGRST116' ? 404 : 500)
    return jsonResponse(data)
  }

  return jsonResponse({ error: 'Invalid action.' }, 400)
})
