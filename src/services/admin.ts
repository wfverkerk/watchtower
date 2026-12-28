import { getSupabaseClient } from './supabaseClient'
import { parseUsageDashboard, type UsageDashboard } from './usageDashboard'

type AdminTeam = {
  id: string
  name: string
  color: string
}

export type AdminOpenEvent = {
  id: string
  actionId: string
  actionType: string
  trackerName: string
  occurredAt: string
  teamName: string
  value: number
}

export type AdminLocationPolicy = {
  enabled: boolean
  maxDistanceMetres: number
}

export type AdminUserDefaults = {
  expertMode: boolean
}

export type AdminMatch = {
  id: string
  startsAt: string
  createdAt: string
  status: 'open' | 'live'
  startedBy: string
  teams: AdminTeam[]
  homeScore: number
  awayScore: number
  openEvents: AdminOpenEvent[]
}

export type AdminClub = {
  id: string
  name: string
  prettyName: string | null
  logoFile: string | null
}

export type AdminClubChange = {
  name: string
  sourceLogoUrl: string | null
  logoFile: string | null
}

export type AdminClubChanges = {
  season: string
  added: AdminClubChange[]
  missingThisSeason: AdminClubChange[]
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Onjuiste beheerreactie.')
  return value as Record<string, unknown>
}

async function invokeAdminFunction(body: Record<string, unknown>) {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.functions.invoke('admin-matches', { body })
  if (error) {
    let detail = ''
    if (error.context instanceof Response) {
      try {
        const response = (await error.context.json()) as { error?: unknown }
        if (typeof response.error === 'string') detail = response.error
      } catch {
        // Keep the SDK error when the edge response has no JSON body.
      }
    }
    throw new Error(detail || error.message)
  }
  return data as unknown
}

export async function loadAdminMatches(password: string): Promise<AdminMatch[]> {
  const data = await invokeAdminFunction({ action: 'list', password })
  if (!Array.isArray(data)) throw new Error('Onjuiste lijst met open wedstrijden.')
  return data.map((value) => {
    const match = record(value)
    if (
      typeof match.id !== 'string' ||
      typeof match.startsAt !== 'string' ||
      !Number.isFinite(Date.parse(match.startsAt)) ||
      typeof match.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(match.createdAt)) ||
      (match.status !== 'open' && match.status !== 'live') ||
      (match.startedBy !== undefined && typeof match.startedBy !== 'string') ||
      !Array.isArray(match.teams) ||
      match.teams.length !== 2 ||
      typeof match.homeScore !== 'number' ||
      typeof match.awayScore !== 'number' ||
      (match.openEvents !== undefined && !Array.isArray(match.openEvents))
    ) {
      throw new Error('Onjuiste wedstrijd uit de beheerpagina.')
    }
    const teams = match.teams.map((value) => {
      const team = record(value)
      if (typeof team.id !== 'string' || typeof team.name !== 'string' || typeof team.color !== 'string') {
        throw new Error('Onjuist team uit de beheerpagina.')
      }
      return { id: team.id, name: team.name, color: team.color }
    })
    const openEvents = (match.openEvents ?? []).map((value) => {
      const event = record(value)
      if (
        typeof event.id !== 'string' ||
        typeof event.actionId !== 'string' ||
        typeof event.actionType !== 'string' ||
        typeof event.trackerName !== 'string' ||
        typeof event.occurredAt !== 'string' ||
        !Number.isFinite(Date.parse(event.occurredAt)) ||
        typeof event.teamName !== 'string' ||
        typeof event.value !== 'number'
      ) {
        throw new Error('Onjuiste actieve registratie uit de beheerpagina.')
      }
      return {
        id: event.id,
        actionId: event.actionId,
        actionType: event.actionType,
        trackerName: event.trackerName,
        occurredAt: event.occurredAt,
        teamName: event.teamName,
        value: event.value,
      }
    })
    return {
      id: match.id,
      startsAt: match.startsAt,
      createdAt: match.createdAt,
      status: match.status,
      startedBy: typeof match.startedBy === 'string' ? match.startedBy : 'Onbekend',
      teams,
      homeScore: match.homeScore,
      awayScore: match.awayScore,
      openEvents,
    }
  })
}

export async function closeAdminMatch(matchId: string, password: string) {
  await invokeAdminFunction({ action: 'close', matchId, password })
}

export async function loadAdminUsageDashboard(password: string, days = 30): Promise<UsageDashboard> {
  return parseUsageDashboard(await invokeAdminFunction({ action: 'usage-dashboard', password, days }))
}

export async function loadAdminLocationPolicy(password: string): Promise<AdminLocationPolicy> {
  const value = await invokeAdminFunction({ action: 'location-policy', password })
  return parseLocationPolicy(value)
}

export async function saveAdminLocationPolicy(
  password: string,
  policy: AdminLocationPolicy,
): Promise<AdminLocationPolicy> {
  const value = await invokeAdminFunction({
    action: 'location-policy:update',
    password,
    enabled: policy.enabled,
    maxDistanceMetres: policy.maxDistanceMetres,
  })
  return parseLocationPolicy(value)
}

function parseLocationPolicy(value: unknown): AdminLocationPolicy {
  const policy = record(value)
  if (
    typeof policy.enabled !== 'boolean' ||
    typeof policy.maxDistanceMetres !== 'number' ||
    !Number.isInteger(policy.maxDistanceMetres) ||
    policy.maxDistanceMetres < 1 ||
    policy.maxDistanceMetres > 10_000
  ) {
    throw new Error('Onjuiste locatie-instellingen uit de beheerpagina.')
  }
  return { enabled: policy.enabled, maxDistanceMetres: policy.maxDistanceMetres }
}

export async function loadAdminUserDefaults(password: string): Promise<AdminUserDefaults> {
  const value = await invokeAdminFunction({ action: 'user-defaults', password })
  return parseUserDefaults(value)
}

export async function saveAdminUserDefaults(password: string, defaults: AdminUserDefaults): Promise<AdminUserDefaults> {
  const value = await invokeAdminFunction({
    action: 'user-defaults:update',
    password,
    expertMode: defaults.expertMode,
  })
  return parseUserDefaults(value)
}

function parseUserDefaults(value: unknown): AdminUserDefaults {
  const defaults = record(value)
  if (typeof defaults.expertMode !== 'boolean') {
    throw new Error('Onjuiste standaardinstellingen uit de beheerpagina.')
  }
  return { expertMode: defaults.expertMode }
}

export async function loadAdminClubs(password: string): Promise<AdminClub[]> {
  const data = await invokeAdminFunction({ action: 'list-clubs', password })
  if (!Array.isArray(data)) throw new Error('Onjuiste lijst met clubs.')
  return data.map((value) => {
    const club = record(value)
    if (
      typeof club.id !== 'string' ||
      typeof club.name !== 'string' ||
      (club.pretty_name !== null && typeof club.pretty_name !== 'string') ||
      (club.logo_file !== null && club.logo_file !== undefined && typeof club.logo_file !== 'string')
    ) {
      throw new Error('Onjuiste club uit de beheerpagina.')
    }
    return {
      id: club.id,
      name: club.name,
      prettyName: club.pretty_name as string | null,
      logoFile: typeof club.logo_file === 'string' ? club.logo_file : null,
    }
  })
}

export async function loadAdminClubChanges(password: string): Promise<AdminClubChanges> {
  let value: unknown
  try {
    value = await invokeAdminFunction({ action: 'club-changes', password })
  } catch (reason) {
    if (reason instanceof Error && reason.message === 'Invalid action.') {
      return loadPublicClubChanges()
    }
    throw reason
  }
  const response = record(value)
  if (
    typeof response.season !== 'string' ||
    !Array.isArray(response.added) ||
    !Array.isArray(response.missingThisSeason)
  ) {
    throw new Error('Onjuiste clubwijzigingen uit de beheerpagina.')
  }
  return {
    season: response.season,
    added: parseClubChanges(response.added),
    missingThisSeason: parseClubChanges(response.missingThisSeason),
  }
}

async function loadPublicClubChanges(): Promise<AdminClubChanges> {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase is not configured.')
  const now = new Date()
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  const [year, month] = date.split('-').map(Number)
  const seasonStartYear = month >= 7 ? year : year - 1
  const [scheduleResult, clubsResult] = await Promise.all([
    client
      .from('zoebas_schedule')
      .select('home_club,away_club,home_logo_url,away_logo_url')
      .gte('match_date', `${seasonStartYear}-07-01`),
    client.from('opponent_teams').select('name,logo_file'),
  ])
  if (scheduleResult.error) throw scheduleResult.error
  if (clubsResult.error) throw clubsResult.error
  const normalize = (name: string) =>
    name
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
  const current = new Map<string, AdminClubChange>()
  for (const match of scheduleResult.data ?? []) {
    for (const [name, sourceLogoUrl] of [
      [match.home_club, match.home_logo_url],
      [match.away_club, match.away_logo_url],
    ] as const) {
      if (!name || normalize(name) === 'zoebas') continue
      const key = normalize(name)
      const existing = current.get(key)
      if (!existing || (!existing.sourceLogoUrl && sourceLogoUrl)) {
        current.set(key, { name, sourceLogoUrl, logoFile: null })
      }
    }
  }
  const catalog = new Map<string, AdminClubChange>(
    (clubsResult.data ?? []).map((club) => [
      normalize(club.name),
      { name: club.name, sourceLogoUrl: null, logoFile: club.logo_file },
    ]),
  )
  return {
    season: `${seasonStartYear}/${String(seasonStartYear + 1).slice(-2)}`,
    added: [...current.entries()]
      .filter(([key]) => !catalog.has(key))
      .map(([, club]) => club)
      .sort((left, right) => left.name.localeCompare(right.name)),
    missingThisSeason: [...catalog.entries()]
      .filter(([key]) => !current.has(key))
      .map(([, club]) => club)
      .sort((left, right) => left.name.localeCompare(right.name)),
  }
}

function parseClubChanges(values: unknown[]): AdminClubChange[] {
  return values.map((value) => {
    const club = record(value)
    if (
      typeof club.name !== 'string' ||
      (club.sourceLogoUrl !== null && typeof club.sourceLogoUrl !== 'string') ||
      (club.logoFile !== null && typeof club.logoFile !== 'string')
    ) {
      throw new Error('Onjuiste clubwijziging uit de beheerpagina.')
    }
    return {
      name: club.name,
      sourceLogoUrl: typeof club.sourceLogoUrl === 'string' ? club.sourceLogoUrl : null,
      logoFile: typeof club.logoFile === 'string' ? club.logoFile : null,
    }
  })
}

export async function updateAdminClub(clubId: string, prettyName: string, password: string): Promise<AdminClub> {
  const value = record(await invokeAdminFunction({ action: 'update-club', clubId, prettyName, password }))
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    (value.pretty_name !== null && typeof value.pretty_name !== 'string') ||
    (value.logo_file !== null && value.logo_file !== undefined && typeof value.logo_file !== 'string')
  ) {
    throw new Error('Onjuiste bijgewerkte club uit de beheerpagina.')
  }
  return {
    id: value.id,
    name: value.name,
    prettyName: value.pretty_name as string | null,
    logoFile: typeof value.logo_file === 'string' ? value.logo_file : null,
  }
}
