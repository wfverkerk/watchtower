import { PGlite } from '@electric-sql/pglite'
import { readFile, readdir } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const db = new PGlite()
const coach = '11111111-1111-4111-8111-111111111111'
const viewer = '22222222-2222-4222-8222-222222222222'
const outsider = '33333333-3333-4333-8333-333333333333'

async function asUser(id: string) {
  await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`)
}

async function asAnonymous() {
  await db.exec(`reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);`)
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, is_anonymous boolean not null default false);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    create schema storage;
    create table storage.objects (bucket_id text, name text);
    insert into storage.objects values ('logos', 'SV ZOEBAS.png'), ('logos', 'SV ZOEBAS.jpg'), ('logos', 'RAP ÉLAN.WEBP'),
      ('logos', 'notes.txt'), ('other', 'ELSEWHERE.png'), ('logos', 'folder/NESTED.png');
  `)
  const directory = 'supabase/migrations'
  for (const file of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(`${directory}/${file}`, 'utf8'))
  }
}, 30_000)
afterAll(async () => {
  await db.close()
})

describe('database migration versioning', () => {
  it('uses a unique version for every migration', async () => {
    const versions = (await readdir('supabase/migrations'))
      .filter((name) => name.endsWith('.sql'))
      .map((name) => name.match(/^(\d+)_/)?.[1])

    expect(versions.every(Boolean)).toBe(true)
    expect(new Set(versions).size).toBe(versions.length)
  })
})

describe('statistics database authorization', () => {
  it('records and summarizes anonymous product usage without raw app data', async () => {
    await asUser(viewer)
    const events = [
      {
        installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        eventName: 'flow_step',
        screen: 'team_setup',
        action: 'continue',
        flow: 'team_setup',
        step: 'stepTeam',
        occurredAt: new Date().toISOString(),
      },
      {
        installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        eventName: 'flow_dropped',
        screen: 'team_setup',
        flow: 'team_setup',
        step: 'stepPlayers',
        occurredAt: new Date().toISOString(),
      },
    ]
    await db.query('select public.record_product_usage_events($1)', [events])
    const dashboard = (
      await db.query<{
        dashboard: {
          installationCount: number
          sessionCount: number
          topActions: { key: string; count: number }[]
          funnels: { flow: string; steps: { step: string; drops: number }[] }[]
        }
      }>('select public.product_usage_dashboard(30) dashboard')
    ).rows[0].dashboard

    expect(dashboard.installationCount).toBe(1)
    expect(dashboard.sessionCount).toBe(1)
    expect(dashboard.topActions).toContainEqual({ key: 'continue', count: 1 })
    expect(dashboard.funnels[0].steps).toContainEqual(expect.objectContaining({ step: 'stepPlayers', drops: 1 }))
    await db.exec('reset role;')
  })

  it('lets the service role read usage analytics for the admin panel', async () => {
    await db.exec(
      `reset role; set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);`,
    )
    const dashboard = (
      await db.query<{ dashboard: { eventCount: number } }>('select public.product_usage_dashboard(30) dashboard')
    ).rows[0].dashboard
    expect(dashboard.eventCount).toBeGreaterThanOrEqual(1)
    await db.exec('reset role;')
  })

  it('publishes statistics while protecting private names and write operations', async () => {
    await db.exec(`insert into auth.users (id, is_anonymous) values ('${coach}', false), ('${viewer}', true), ('${outsider}', false);
      insert into public.statistics_coaches values ('x12-1', '${coach}'), ('x12-1', '${viewer}');`)
    await db.exec(`with player as (
      insert into public.statistics_players (team_id, public_name, jersey_number, is_private)
      values ('x12-1', null, '12', true) returning id
    ) insert into public.statistics_private_names (player_id, name) select id, 'Secret Name' from player;`)
    await asUser(coach)
    await expect(
      db.query("select public.statistics_save_player('x12-1', null, 'Secret Name', '12', true)"),
    ).rejects.toThrow('permission denied')
    const coachRoster = (
      await db.query<{ roster: { id: string; name: string | null; isPrivate: boolean }[] }>(
        "select public.statistics_roster('x12-1') roster",
      )
    ).rows[0].roster
    const privatePlayer = coachRoster.find((player) => player.isPrivate)!
    expect(privatePlayer.name).toBe('Secret Name')

    await asAnonymous()
    const publicTeams = (
      await db.query<{ teams: { id: string; name: string; isCoach: boolean }[] }>(
        'select public.statistics_my_teams() teams',
      )
    ).rows[0].teams
    expect(publicTeams).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'x12-1', isCoach: false })]))
    const anonymousRoster = (
      await db.query<{ roster: { name: string | null; isPrivate: boolean }[] }>(
        "select public.statistics_roster('x12-1') roster",
      )
    ).rows[0].roster
    expect(anonymousRoster.find((player) => player.isPrivate)?.name).toBeNull()
    await expect(db.query("select public.statistics_history('x12-1')")).resolves.toBeTruthy()

    await asUser(outsider)
    await expect(db.query("select public.statistics_save_player('x12-1', null, 'Test', '1', false)")).rejects.toThrow(
      'permission denied',
    )
    const [catalogPlayer] = (
      await db.query<{ player_name: string }>(
        "select player_names[1] player_name from public.zoebas_teams where id = 'x12-1'",
      )
    ).rows
    const change = [{ position: 1, name: catalogPlayer.player_name, expected: null, number: '7' }]
    await expect(db.query('select public.save_zoebas_jersey_numbers($1, $2)', ['x12-1', change])).rejects.toThrow(
      'Coach access required',
    )

    await db.exec(`reset role; set role anon; select set_config('request.jwt.claim.sub', '${coach}', false);`)
    await expect(db.query('select public.save_zoebas_jersey_numbers($1, $2)', ['x12-1', change])).rejects.toThrow(
      'permission denied',
    )
    await asUser(coach)
    await db.query('select public.save_zoebas_jersey_numbers($1, $2)', ['x12-1', change])

    await asUser(viewer)
    const publicRoster = (
      await db.query<{ roster: { name: string | null; isPrivate: boolean }[] }>(
        "select public.statistics_roster('x12-1') roster",
      )
    ).rows[0].roster
    expect(publicRoster.find((player) => player.isPrivate)?.name).toBeNull()
    await expect(db.query('select * from public.statistics_private_names')).rejects.toThrow('permission denied')
    await expect(db.query("select public.statistics_save_player('x12-1', null, 'Test', '1', false)")).rejects.toThrow(
      'permission denied',
    )

    const localId = `home-${privatePlayer.id}`
    const startsAt = new Date().toISOString()
    const created = (
      await db.query<{ result: { match_id: string; game_data: unknown } }>(
        'select public.create_match_session($1, $2, $3) result',
        [
          {
            teams: [
              { id: 'home', name: 'Team', color: '#000000' },
              { id: 'away', name: 'Opponent', color: '#000000' },
            ],
            matchInfo: { startsAt },
            players: [{ id: localId, name: 'Secret Name', jerseyNumber: '12' }],
            timeline: [
              { type: 'substitution', in: [{ id: localId, name: 'Secret Name', jerseyNumber: '12' }], out: [] },
            ],
          },
          'Viewer',
          startsAt,
        ],
      )
    ).rows[0].result
    expect(JSON.stringify(created.game_data)).not.toContain('Secret Name')

    const snapshot = {
      teams: [
        { id: 'home', name: 'Team' },
        { id: 'away', name: 'Opponent' },
      ],
      players: [
        {
          id: localId,
          teamId: 'home',
          jerseyNumber: '12',
          isCoach: false,
          name: 'Secret Name',
          statisticsPrivate: true,
        },
      ],
      actions: [
        { id: 'a', teamId: 'home', playerId: localId, type: 'score', value: 2, createdAt: 1, name: 'Secret Name' },
      ],
      matchDate: null,
      catalogTeamId: 'x12-1',
    }
    await db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [created.match_id, snapshot])
    await db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [created.match_id, snapshot])
    await expect(
      db.query('select public.save_match_scorer_snapshot($1, 2, 0, $2)', [created.match_id, snapshot]),
    ).rejects.toThrow('another device')
    await expect(
      db.query('select public.save_match_scorer_snapshot($1, 2, 1, $2)', [
        created.match_id,
        { ...snapshot, catalogTeamId: 'x12-2' },
      ]),
    ).rejects.toThrow('team cannot change')
    await expect(
      db.query("select public.statistics_finish_match($1, 'x12-2', $2)", [created.match_id, viewer]),
    ).rejects.toThrow('team does not match')
    await db.query("select public.statistics_finish_match($1, 'x12-1', $2)", [created.match_id, viewer])
    await db.query("select public.statistics_link_player('x12-1', $1, $2, $3, $4)", [
      created.match_id,
      viewer,
      localId,
      privatePlayer.id,
    ])

    const corrected = { ...snapshot, actions: [{ ...snapshot.actions[0], value: 3 }] }
    await db.query('select public.save_match_scorer_snapshot($1, 2, 1, $2)', [created.match_id, corrected])
    const history = (
      await db.query<{ history: { snapshot: { actions: { value: number }[] }; links: Record<string, string> }[] }>(
        "select public.statistics_history('x12-1') history",
      )
    ).rows[0].history
    expect(history[0].snapshot.actions[0].value).toBe(3)
    expect(history[0].links[localId]).toBe(privatePlayer.id)
    expect(JSON.stringify(history)).not.toContain('Secret Name')

    await asUser(outsider)
    await asAnonymous()
    const publicReport = (
      await db.query<{ report: unknown }>('select public.completed_match_report($1) report', [created.match_id])
    ).rows[0].report
    expect(publicReport).toBeTruthy()
    expect(JSON.stringify(publicReport)).toContain('Speler 12')
    expect(JSON.stringify(publicReport)).not.toContain('Secret Name')
    await asUser(outsider)

    await expect(
      db.query('select public.match_select_official_scorer($1, $2)', [created.match_id, viewer]),
    ).rejects.toThrow('Match membership')
    await db.query("select public.join_match_session($1, 'Other scorer')", [created.match_id])
    await expect(db.query('select * from public.match_scorer_snapshots')).rejects.toThrow('permission denied')
    await db.query("select public.statistics_link_player('x12-1', $1, $2, $3, $4)", [
      created.match_id,
      viewer,
      localId,
      privatePlayer.id,
    ])
    await db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [created.match_id, snapshot])
    await expect(
      db.query('select public.match_select_official_scorer($1, $2)', [created.match_id, outsider]),
    ).rejects.toThrow('Only the scorer')
    await expect(db.query("select public.statistics_history('x12-1')")).resolves.toBeTruthy()
    await asUser(viewer)
    const changed = (
      await db.query<{ history: { trackerId: string }[] }>("select public.statistics_history('x12-1') history")
    ).rows[0].history
    expect(changed[0].trackerId).toBe(viewer)
  }, 30_000)

  it('allows joining a future game and enforces close permissions', async () => {
    await asUser(coach)
    const game = {
      teams: [
        { id: 'home', name: 'Team', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    const created = (
      await db.query<{ result: { match_id: string } }>(
        "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() + interval '1 day')), 'Coach', now() + interval '1 day') result",
        [game],
      )
    ).rows[0].result
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [created.match_id])
    await expect(db.query('select public.close_match_session($1)', [created.match_id])).rejects.toThrow(
      'creator or a team coach',
    )
    await expect(db.query('select public.set_live_match_tracker($1, $2)', [created.match_id, viewer])).rejects.toThrow(
      'creator or a team coach',
    )
    await asUser(coach)
    await db.query('select public.set_live_match_tracker($1, $2)', [created.match_id, viewer])
    const scorers = (
      await db.query<{ result: { liveTrackerId: string; canManageLive: boolean } }>(
        'select public.match_scorers($1) result',
        [created.match_id],
      )
    ).rows[0].result
    expect(scorers.liveTrackerId).toBe(viewer)
    expect(scorers.canManageLive).toBe(true)
    await db.query('select public.close_match_session($1)', [created.match_id])
    await asUser(outsider)
    await expect(db.query("select public.join_match_session($1, 'Outsider')", [created.match_id])).rejects.toThrow(
      'closed',
    )
    await db.exec(
      `reset role; update public.shared_matches set session_close_requested_at = now() - interval '11 minutes' where id = '${created.match_id}';`,
    )
    await asUser(outsider)
    await expect(db.query("select public.join_match_session($1, 'Outsider')", [created.match_id])).rejects.toThrow(
      'Session is closed',
    )

    await asUser(coach)
    const lateSession = (
      await db.query<{ result: { match_id: string } }>(
        "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() - interval '180 minutes')), 'Coach', now() - interval '180 minutes') result",
        [game],
      )
    ).rows[0].result
    await asUser(outsider)
    await db.query("select public.join_match_session($1, 'Outsider')", [lateSession.match_id])
    const sessions = (await db.query<{ result: { id: string }[] }>('select public.list_match_sessions(false) result'))
      .rows[0].result
    expect(sessions.map((session) => session.id)).toContain(lateSession.match_id)
  })

  it('accepts a matching offline game after closure exactly once and swaps team sides', async () => {
    const starts = '2026-11-13T12:00:00Z'
    const localId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const source = {
      teams: [
        { id: 'home', name: 'Team A', color: '#000000' },
        { id: 'away', name: 'Team B', color: '#000000' },
      ],
      players: [],
      actions: [],
      matchInfo: { id: 'manual-source', date: '2026-11-13', startTime: '12:00', venue: '', startsAt: starts },
    }
    await asUser(coach)
    const created = (
      await db.query<{ result: { match_id: string } }>('select public.create_match_session($1, $2, $3) result', [
        source,
        'Coach',
        starts,
      ])
    ).rows[0].result
    await db.query('select public.close_match_session($1)', [created.match_id])
    const local = {
      teams: [
        { id: 'home', name: 'Team B' },
        { id: 'away', name: 'Team A' },
      ],
      players: [{ id: 'home-1', name: 'Private', jerseyNumber: '12', statisticsPrivate: true }],
      actions: [{ id: 'score-1', playerId: 'home-1', teamId: 'home', type: 'score', value: 2, createdAt: 1 }],
      matchInfo: { id: 'manual-local', date: '2026-11-13', startTime: '12:00', venue: '', startsAt: starts },
    }
    await asUser(viewer)
    await expect(
      db.query('select public.submit_offline_match($1, $2, $3, $4, $5)', [
        created.match_id,
        localId,
        local,
        '2026-11-13T12:01:00Z',
        'Viewer',
      ]),
    ).rejects.toThrow('start metadata does not match')
    await expect(
      db.query('select public.submit_offline_match($1, $2, $3, $4, $5)', [
        created.match_id,
        localId,
        { ...local, actions: [{ ...local.actions[0], shotLocation: { area: 'opponent', x: 200, y: 1 } }] },
        starts,
        'Viewer',
      ]),
    ).rejects.toThrow('Invalid local match actions')
    for (let i = 0; i < 2; i++) {
      await db.query('select public.submit_offline_match($1, $2, $3, $4, $5)', [
        created.match_id,
        localId,
        local,
        starts,
        'Viewer',
      ])
    }
    const events = (
      await db.query<{ action_data: { teamId: string; playerId: string } }>(
        "select action_data from public.match_events where match_id = $1 and action_id = 'score-1'",
        [created.match_id],
      )
    ).rows
    expect(events).toHaveLength(1)
    expect(events[0].action_data).toMatchObject({ teamId: 'away', playerId: 'away-1' })
    await expect(
      db.query('select public.submit_offline_match($1, $2, $3, $4, $5)', [
        created.match_id,
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        local,
        starts,
        'Viewer',
      ]),
    ).rejects.toThrow('already has a registration')
    await db.exec('reset role')
    const saved = (
      await db.query<{ game_data: { players: { name: string }[] } }>(
        'select game_data from public.match_offline_submissions where local_id = $1',
        [localId],
      )
    ).rows[0].game_data
    expect(saved.players[0].name).toBe('Speler 12')
  })

  it('accepts a rebound without a player and the extended turnover types', async () => {
    const starts = '2026-11-13T12:00:00Z'
    const localId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    const game = {
      teams: [
        { id: 'home', name: 'Team A', color: '#000000' },
        { id: 'away', name: 'Team B', color: '#000000' },
      ],
      players: [{ id: 'home-1', name: 'Player', teamId: 'home', jerseyNumber: '1' }],
      actions: [
        {
          id: 'miss-1',
          playerId: 'home-1',
          teamId: 'home',
          type: 'missed_shot',
          value: 2,
          createdAt: 1,
          groupId: 'group-1',
        },
        {
          id: 'rebound-1',
          playerId: null,
          teamId: 'away',
          type: 'defensive_rebound',
          value: 1,
          createdAt: 2,
          groupId: 'group-1',
        },
        {
          id: 'turnover-1',
          playerId: 'home-1',
          teamId: 'home',
          type: 'turnover',
          value: 1,
          createdAt: 3,
          turnoverType: 'carry',
        },
      ],
      matchInfo: { id: 'manual-local', date: '2026-11-13', startTime: '12:00', venue: '', startsAt: starts },
    }
    await asUser(coach)
    const matchId = (
      await db.query<{ result: { match_id: string } }>(
        'select public.submit_offline_match(null, $1, $2, $3, $4) result',
        [localId, game, starts, 'Coach'],
      )
    ).rows[0].result.match_id
    const rebound = (
      await db.query<{ action_data: { playerId: string | null; type: string } }>(
        "select action_data from public.match_events where match_id = $1 and action_id = 'rebound-1'",
        [matchId],
      )
    ).rows[0].action_data
    expect(rebound).toMatchObject({ playerId: null, type: 'defensive_rebound' })
    const turnover = (
      await db.query<{ action_data: { turnoverType: string } }>(
        "select action_data from public.match_events where match_id = $1 and action_id = 'turnover-1'",
        [matchId],
      )
    ).rows[0].action_data
    expect(turnover).toMatchObject({ turnoverType: 'carry' })
  })

  it('creates an offline-only game exactly once with an official scorer snapshot', async () => {
    const starts = '2026-11-13T12:00:00Z'
    const localId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const game = {
      teams: [
        { id: 'home', name: 'Team A', color: '#000000' },
        { id: 'away', name: 'Team B', color: '#000000' },
      ],
      players: [{ id: 'home-1', name: 'Player', teamId: 'home', jerseyNumber: '1' }],
      actions: [{ id: 'score-2', playerId: 'home-1', teamId: 'home', type: 'score', value: 2, createdAt: 1 }],
      matchInfo: { id: 'manual-local', date: '2026-11-13', startTime: '12:00', venue: '', startsAt: starts },
    }
    await asUser(coach)
    const submit = async () =>
      (
        await db.query<{ result: { match_id: string } }>(
          'select public.submit_offline_match(null, $1, $2, $3, $4) result',
          [localId, game, starts, 'Coach'],
        )
      ).rows[0].result.match_id
    const matchId = await submit()
    expect(await submit()).toBe(matchId)
    const snapshot = (
      await db.query<{ result: { snapshot: { actions: unknown[] } } }>('select public.my_match_snapshot($1) result', [
        matchId,
      ])
    ).rows[0].result
    expect(snapshot.snapshot.actions).toHaveLength(1)
    const events = (
      await db.query<{ count: number }>('select count(*)::integer count from public.match_events where match_id = $1', [
        matchId,
      ])
    ).rows[0].count
    expect(events).toBe(1)
  })

  it('marks a submitted practice game in the team statistics history', async () => {
    const starts = '2026-11-12T18:00:00Z'
    const game = {
      teams: [
        { id: 'home', name: 'M16-1', color: '#000000' },
        { id: 'away', name: 'M16-1', club: 'Vrienden', color: '#000000' },
      ],
      players: [
        { id: 'home-1', name: 'Player', teamId: 'home', jerseyNumber: '1' },
        { id: 'away-1', name: 'Guest', teamId: 'away', jerseyNumber: '7' },
      ],
      actions: [{ id: 'practice-score', playerId: 'home-1', teamId: 'home', type: 'score', value: 2, createdAt: 1 }],
      catalogTeamId: 'x12-1',
      matchInfo: {
        id: 'practice-1',
        date: '2026-11-12',
        startTime: '19:00',
        venue: '',
        startsAt: starts,
        kind: 'practice',
      },
    }
    await asUser(coach)
    const matchId = (
      await db.query<{ result: { match_id: string } }>(
        'select public.submit_offline_match(null, $1, $2, $3, $4) result',
        ['cccccccc-cccc-4ccc-8ccc-cccccccccccc', game, starts, 'Coach'],
      )
    ).rows[0].result.match_id
    await db.query("select public.statistics_finish_match($1, 'x12-1', $2)", [matchId, coach])
    const history = (
      await db.query<{ history: { id: string; practice: boolean; teamClubs: Record<string, string> }[] }>(
        "select public.statistics_history('x12-1') history",
      )
    ).rows[0].history
    expect(history.find((item) => item.id === matchId)).toMatchObject({
      practice: true,
      teamClubs: { away: 'Vrienden' },
    })
    expect(history.filter((item) => item.id !== matchId).every((item) => item.practice === false)).toBe(true)
  })

  it('rejects an offline submission when both teams and clubs are the same', async () => {
    const starts = '2026-11-12T18:00:00Z'
    const game = {
      teams: [
        { id: 'home', name: 'M16-1', club: 'Vrienden', color: '#000000' },
        { id: 'away', name: ' m16-1 ', club: ' vrienden ', color: '#000000' },
      ],
      players: [],
      actions: [],
      matchInfo: {
        id: 'practice-same-team',
        date: '2026-11-12',
        startTime: '19:00',
        venue: '',
        startsAt: starts,
        kind: 'practice',
      },
    }

    await asUser(coach)
    await expect(
      db.query('select public.submit_offline_match(null, $1, $2, $3, $4)', [
        'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        game,
        starts,
        'Coach',
      ]),
    ).rejects.toThrow('Two different teams are required')
  })

  it("exposes other scorers' current events and score links with the official statistics history", async () => {
    const starts = new Date().toISOString()
    const game = {
      teams: [
        { id: 'home', name: 'Team A', color: '#000000' },
        { id: 'away', name: 'Team B', color: '#000000' },
      ],
      players: [],
      actions: [],
      catalogTeamId: 'x12-1',
      matchInfo: { id: 'manual-contrib', date: '2026-11-13', startTime: '12:00', venue: '', startsAt: starts },
    }
    await asUser(coach)
    const matchId = (
      await db.query<{ result: { match_id: string } }>('select public.create_match_session($1, $2, $3) result', [
        game,
        'Coach',
        starts,
      ])
    ).rows[0].result.match_id
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [matchId])
    const event = (id: string, type: string, action: Record<string, unknown>) =>
      db.query(
        `insert into public.match_events (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at)
       values (gen_random_uuid(), $1, auth.uid(), 'Viewer', $2, $3, $4, now())`,
        [matchId, id, type, action],
      )
    const score = {
      id: 'v-score',
      teamId: 'home',
      playerId: 'home-1',
      type: 'score',
      value: 2,
      createdAt: 1,
      groupId: 'g',
    }
    await event('v-score', 'action_added', score)
    await event('v-assist', 'action_added', {
      id: 'v-assist',
      teamId: 'home',
      playerId: 'home-2',
      type: 'assist',
      value: 1,
      createdAt: 1,
      groupId: 'g',
    })
    await event('v-removed', 'action_added', { ...score, id: 'v-removed' })
    await event('v-removed', 'action_removed', { ...score, id: 'v-removed' })
    await event('v-score', 'action_updated', { ...score, value: 3 })
    await asUser(coach)
    await db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [
      matchId,
      {
        teams: game.teams.map(({ id, name }) => ({ id, name })),
        players: [{ id: 'home-1', teamId: 'home', jerseyNumber: '1', isCoach: false, statisticsPrivate: false }],
        actions: [{ id: 'c-score', teamId: 'home', playerId: null, type: 'score', value: 3, createdAt: 1 }],
        matchDate: null,
        catalogTeamId: 'x12-1',
      },
    ])
    await db.query("select public.statistics_finish_match($1, 'x12-1', $2)", [matchId, coach])
    await db.query("select public.set_match_score_link($1, $2, $3, 'v-score', 'separate', null)", [
      matchId,
      coach,
      viewer,
    ])
    const history = (
      await db.query<{
        history: {
          id: string
          contributions: { trackerName: string; actions: { id: string; value: number }[] }[]
          scoreLinks: { mode: string }[]
        }[]
      }>("select public.statistics_history('x12-1') history")
    ).rows[0].history.find((item) => item.id === matchId)!
    expect(history.contributions).toHaveLength(1)
    expect(history.contributions[0].trackerName).toBe('Viewer')
    expect(history.contributions[0].actions.map((action) => [action.id, action.value])).toEqual([
      ['v-assist', 1],
      ['v-score', 3],
    ])
    expect(history.scoreLinks).toEqual([
      { contributorId: viewer, contributorActionId: 'v-score', mode: 'separate', sourceActionId: null },
    ])
  }, 30_000)

  it('lets everyone read but nobody change the opponent team list', async () => {
    await db.exec("reset role; insert into public.opponent_teams (name, logo_file) values ('Apollo', 'APOLLO.png')")
    await db.exec('set role anon')
    expect((await db.query('select name, logo_file from public.opponent_teams order by name')).rows).toEqual(
      expect.arrayContaining([
        { name: 'Apollo', logo_file: 'APOLLO.png' },
        { name: 'Rap Élan', logo_file: 'RAP ÉLAN.WEBP' },
        { name: 'Sv Zoebas', logo_file: 'SV ZOEBAS.jpg' },
      ]),
    )
    await expect(db.query("insert into public.opponent_teams (name) values ('Hack')")).rejects.toThrow(
      'permission denied',
    )
    await db.exec('reset role')
    await expect(db.query("insert into public.opponent_teams (name) values (' APOLLO ')")).rejects.toThrow(
      'duplicate key',
    )
  })

  it('opens a scheduled session once, walks the status lifecycle and locks writes outside review', async () => {
    await db.exec(`reset role; insert into public.zoebas_schedule (id, kind, match_date, start_time, home_team, away_team)
      values ('status-game', 'program', (now() at time zone 'Europe/Amsterdam')::date,
        ((now() at time zone 'Europe/Amsterdam') + interval '5 minutes')::time, 'X12-1', 'Opponent');`)
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    const statusOf = async (id: string) =>
      (
        await db.query<{ status: string }>(
          "select s->>'status' status from jsonb_array_elements(public.list_match_sessions(true)) s where s->>'id' = $1",
          [id],
        )
      ).rows[0]?.status

    await asUser(coach)
    const opened = (
      await db.query<{ result: { match_id: string } }>(
        "select public.open_schedule_session('status-game', $1, 'Coach') result",
        [gameData],
      )
    ).rows[0].result
    const again = (
      await db.query<{ result: { match_id: string } }>(
        "select public.open_schedule_session('status-game', $1, 'Coach') result",
        [gameData],
      )
    ).rows[0].result
    expect(again.match_id).toBe(opened.match_id)
    await expect(
      db.query("select public.open_schedule_session('status-game', $1, 'Coach')", [
        { ...gameData, teams: [gameData.teams[1], gameData.teams[0]] },
      ]),
    ).rejects.toThrow('do not match')
    expect(await statusOf(opened.match_id)).toBe('open')
    const loggingStartedAt = (
      await db.query<{ logging_started_at: string }>(
        "select s->>'loggingStartedAt' logging_started_at from jsonb_array_elements(public.list_match_sessions(true)) s where s->>'id' = $1",
        [opened.match_id],
      )
    ).rows[0].logging_started_at
    expect(Number.isFinite(Date.parse(loggingStartedAt))).toBe(true)

    await db.exec(
      `reset role; update public.shared_matches set session_starts_at = now() - interval '1 minute' where id = '${opened.match_id}';`,
    )
    expect(await statusOf(opened.match_id)).toBe('live')

    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [opened.match_id])
    await db.exec(
      `reset role; update public.shared_matches
       set scorer_location_verified_at = now()
       where id = '${opened.match_id}';`,
    )
    await asUser(viewer)
    const insertEvent = `insert into public.match_events (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at)
      values (gen_random_uuid(), '${opened.match_id}', '${viewer}', 'Viewer', gen_random_uuid()::text, 'action_added', '{}', now())`
    await db.exec(insertEvent)

    await asUser(coach)
    await db.query('select public.close_match_session($1)', [opened.match_id])
    expect(await statusOf(opened.match_id)).toBe('closed')
    await asUser(viewer)
    await expect(db.exec(insertEvent)).rejects.toThrow('Session is locked')
    await expect(db.query("select public.join_match_session($1, 'Late')", [opened.match_id])).rejects.toThrow('closed')

    await db.exec(
      `reset role; update public.shared_matches set session_close_requested_at = now() - interval '11 minutes' where id = '${opened.match_id}';`,
    )
    expect(await statusOf(opened.match_id)).toBe('in_review')
    await asUser(viewer)
    await expect(db.exec(insertEvent)).rejects.toThrow('Session is locked')
    await asUser(coach)
    await db.exec(insertEvent.replace(`'${viewer}', 'Viewer'`, `'${coach}', 'Coach'`))
    await asUser(viewer)
    await expect(db.query('select public.set_session_final($1)', [opened.match_id])).rejects.toThrow(
      'permission denied',
    )
    await db.exec(
      `reset role; update public.shared_matches set review_status = 'final' where id = '${opened.match_id}';`,
    )
    expect(await statusOf(opened.match_id)).toBe('final')
    await expect(db.exec(insertEvent.replace(`'${viewer}', 'Viewer'`, `'${coach}', 'Coach'`))).rejects.toThrow(
      'Session is locked',
    )
  })

  it('opens a live result row as a scheduled scoring session', async () => {
    await db.exec(`reset role; insert into public.zoebas_schedule (id, kind, match_date, start_time, home_team, away_team, status)
      values ('live-result', 'result', current_date, localtime - interval '5 minutes', 'X12-1', 'Opponent', 'Live');`)
    await asUser(viewer)
    const startsAt = await db.query<{ starts_at: string }>(
      "select (match_date + start_time) at time zone 'Europe/Amsterdam' starts_at from public.zoebas_schedule where id = 'live-result'",
    )
    const start = startsAt.rows[0].starts_at
    const result = await db.query<{ value: { match_id: string } }>(
      "select public.open_schedule_session('live-result', $1, 'Scorer') value",
      [
        {
          teams: [
            { id: 'home', name: 'X12-1', color: '#000' },
            { id: 'away', name: 'Opponent', color: '#fff' },
          ],
          players: [],
          matchInfo: { startsAt: start },
        },
      ],
    )
    expect(result.rows[0].value.match_id).toBeTruthy()
  })

  it('only lets a scheduled scorer take the role within 100 metres of the match', async () => {
    await db.exec(`reset role; insert into public.zoebas_schedule
      (id, kind, match_date, start_time, home_team, away_team, latitude, longitude)
      values ('location-game', 'program', current_date, localtime + interval '5 minutes',
        'X12-1', 'Opponent', 52.1, 4.3);`)
    await asUser(coach)
    const opened = (
      await db.query<{ result: { match_id: string } }>(
        `select public.open_schedule_session('location-game', $1, 'Coach') result`,
        [
          {
            teams: [
              { id: 'home', name: 'X12-1', color: '#000' },
              { id: 'away', name: 'Opponent', color: '#fff' },
            ],
            players: [],
          },
        ],
      )
    ).rows[0].result

    await expect(
      db.query('select public.transfer_match_scorer($1, $2, $3)', [opened.match_id, 52.1, 4.3]),
    ).resolves.toBeTruthy()
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [opened.match_id])
    await expect(
      db.query('select public.transfer_match_scorer($1, $2, $3)', [opened.match_id, 52.101, 4.3]),
    ).rejects.toThrow('within 100 metres')
    await expect(db.query('select public.transfer_match_scorer($1)', [opened.match_id])).rejects.toThrow(
      'current match location',
    )
    await db.exec(
      `reset role; update public.shared_matches
       set scorer_location_verified_at = now() - interval '31 seconds'
       where id = '${opened.match_id}';`,
    )
    await asUser(coach)
    await expect(
      db.exec(`insert into public.match_events
        (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at)
        values (gen_random_uuid(), '${opened.match_id}', '${coach}', 'Coach', gen_random_uuid()::text,
          'action_added', '{}', now())`),
    ).rejects.toThrow('fresh match location')
    await db.query('select public.verify_match_scorer_location($1, $2, $3)', [opened.match_id, 52.1, 4.3])
    await db.exec(`insert into public.match_events
      (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at)
      values (gen_random_uuid(), '${opened.match_id}', '${coach}', 'Coach', gen_random_uuid()::text,
        'action_added', '{}', now())`)

    const released = (
      await db.query<{ result: { released: boolean } }>(
        'select public.verify_match_scorer_location($1, $2, $3) result',
        [opened.match_id, 52.101, 4.3],
      )
    ).rows[0].result
    expect(released.released).toBe(true)
    const scorerAfterLeaving = (
      await db.query<{ scorer_id: string | null }>('select scorer_id from public.shared_matches where id = $1', [
        opened.match_id,
      ])
    ).rows[0].scorer_id
    expect(scorerAfterLeaving).toBeNull()

    await asUser(viewer)
    await db.query('select public.transfer_match_scorer($1, $2, $3)', [opened.match_id, 52.1, 4.3])
    await db.query('select public.release_match_scorer($1)', [opened.match_id])
    await db.exec(`reset role; update public.app_settings
      set value = '{"enabled": false, "maxDistanceMetres": 250}'::jsonb
      where key = 'match_location_restriction';`)
    await asUser(coach)
    await db.query('select public.transfer_match_scorer($1)', [opened.match_id])
    await db.query('select public.release_match_scorer($1)', [opened.match_id])
    await db.exec(`reset role; update public.app_settings
      set value = '{"enabled": true, "maxDistanceMetres": 250}'::jsonb
      where key = 'match_location_restriction';`)
    await asUser(viewer)
    await db.query('select public.transfer_match_scorer($1, $2, $3)', [opened.match_id, 52.101, 4.3])
    await db.exec(`reset role; update public.app_settings
      set value = '{"enabled": true, "maxDistanceMetres": 100}'::jsonb
      where key = 'match_location_restriction';`)
  })

  it('exposes configurable user defaults without requiring authentication', async () => {
    await db.exec(`reset role; update public.app_settings
      set value = '{"expertMode": true}'::jsonb
      where key = 'user_defaults'; set role anon;`)
    const defaults = (await db.query<{ defaults: { expertMode: boolean } }>('select public.user_defaults() defaults'))
      .rows[0].defaults
    expect(defaults).toEqual({ expertMode: true })
    await db.exec(`reset role; update public.app_settings
      set value = '{"expertMode": false}'::jsonb
      where key = 'user_defaults';`)
  })

  it('lets only the scorer register and prevents active role takeover while a match is live', async () => {
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    const snapshot = {
      teams: [
        { id: 'home', name: 'X12-1' },
        { id: 'away', name: 'Opponent' },
      ],
      players: [],
      actions: [],
      matchDate: null,
      catalogTeamId: 'x12-1',
    }
    const create = async () =>
      (
        await db.query<{ result: { match_id: string } }>(
          "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() - interval '1 minute')), 'Coach', now() - interval '1 minute') result",
          [gameData],
        )
      ).rows[0].result.match_id
    const insertEvent = (
      matchId: string,
      user: string,
      name: string,
    ) => `insert into public.match_events (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at)
      values (gen_random_uuid(), '${matchId}', '${user}', '${name}', gen_random_uuid()::text, 'action_added', '{}', now())`
    const transfer = async (matchId: string) =>
      (
        await db.query<{ result: { changed: boolean; previousScorerId: string } }>(
          'select public.transfer_match_scorer($1) result',
          [matchId],
        )
      ).rows[0].result
    const scorers = async (matchId: string) =>
      (await db.query<{ result: Record<string, unknown> }>('select public.match_scorers($1) result', [matchId])).rows[0]
        .result

    await asUser(coach)
    const shared = await create()
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [shared])
    await db.exec(insertEvent(shared, viewer, 'Viewer'))
    await asUser(coach)
    await expect(db.query('select public.transfer_match_scorer($1)', [shared])).rejects.toThrow('several scorers')

    const legacy = await create()
    await db.exec(`reset role; update public.shared_matches set live_tracker_id = null where id = '${legacy}';`)
    await asUser(coach)
    await db.exec(insertEvent(legacy, coach, 'Coach'))
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [legacy])
    await db.exec('reset role;')
    expect(
      (
        await db.query<{ count: number }>(
          'select count(*)::integer count from public.shared_match_members where match_id = $1 and user_id = $2',
          [legacy, viewer],
        )
      ).rows[0].count,
    ).toBe(1)
    await asUser(viewer)
    await expect(db.query('select public.transfer_match_scorer($1)', [legacy])).rejects.toThrow('not possible')
    await db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [legacy, snapshot])
    await expect(db.query("select public.statistics_finish_match($1, 'x12-1', $2)", [legacy, viewer])).rejects.toThrow(
      'Only the scorer',
    )
    await db.exec(`reset role; update public.shared_matches set finished_at = now() where id = '${legacy}';`)
    await asUser(viewer)
    await expect(db.query('select public.match_select_official_scorer($1, $2)', [legacy, viewer])).rejects.toThrow(
      'Only the scorer',
    )

    await asUser(coach)
    const matchId = await create()
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [matchId])
    await asUser(coach)
    expect((await transfer(matchId)).changed).toBe(true)
    expect((await transfer(matchId)).changed).toBe(false)
    await db.exec(insertEvent(matchId, coach, 'Coach'))
    await db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [matchId, snapshot])
    expect(await scorers(matchId)).toMatchObject({
      scorerId: coach,
      scorerName: 'Coach',
      liveTrackerId: coach,
      canTakeOver: false,
    })

    await asUser(viewer)
    await expect(db.exec(insertEvent(matchId, viewer, 'Viewer'))).rejects.toThrow('not_scorer')
    await expect(
      db.query('select public.save_match_scorer_snapshot($1, 1, 0, $2)', [matchId, snapshot]),
    ).rejects.toThrow('not_scorer')
    expect(await scorers(matchId)).toMatchObject({ scorerId: coach, canTakeOver: false })
    expect((await scorers(matchId)).lastEventAt).not.toBeNull()

    await expect(transfer(matchId)).rejects.toThrow('not possible')
    await asUser(coach)
    await db.exec(insertEvent(matchId, coach, 'Coach'))
    await expect(db.query('select public.set_live_match_tracker($1, $2)', [matchId, coach])).rejects.toThrow(
      'transfer_match_scorer',
    )
    await asUser(viewer)
    await expect(db.query("select public.statistics_finish_match($1, 'x12-1', $2)", [matchId, coach])).rejects.toThrow(
      'Only the scorer',
    )

    await db.exec(`reset role; update public.shared_matches set finished_at = now() where id = '${matchId}';`)
    await asUser(viewer)
    await expect(db.query('select public.transfer_match_scorer($1)', [matchId])).rejects.toThrow('not possible')
  })

  it('lets only the current scorer release the live scorer role', async () => {
    await asUser(coach)
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      matchInfo: { startsAt: new Date(Date.now() - 60_000).toISOString() },
    }
    const match = (
      await db.query<{ result: { match_id: string } }>("select public.create_match_session($1, 'Coach', $2) result", [
        gameData,
        gameData.matchInfo.startsAt,
      ])
    ).rows[0].result
    await db.query('select public.transfer_match_scorer($1)', [match.match_id])
    await asUser(viewer)
    await expect(db.query('select public.release_match_scorer($1)', [match.match_id])).rejects.toThrow('current scorer')
    await asUser(coach)
    await db.query('select public.release_match_scorer($1)', [match.match_id])
    const scorerId = (
      await db.query<{ scorer_id: string | null }>('select scorer_id from public.shared_matches where id = $1', [
        match.match_id,
      ])
    ).rows[0].scorer_id
    expect(scorerId).toBeNull()
  })

  it('lets only a team coach take over a match in review', async () => {
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    const insertEvent = (
      matchId: string,
      user: string,
      name: string,
    ) => `insert into public.match_events (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at)
      values (gen_random_uuid(), '${matchId}', '${user}', '${name}', gen_random_uuid()::text, 'action_added', '{}', now())`
    await asUser(coach)
    const matchId = (
      await db.query<{ result: { match_id: string } }>(
        "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() - interval '1 minute')), 'Coach', now() - interval '1 minute') result",
        [gameData],
      )
    ).rows[0].result.match_id
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [matchId])
    await asUser(outsider)
    await db.query("select public.join_match_session($1, 'Outsider')", [matchId])
    await asUser(viewer)
    await db.query('select public.transfer_match_scorer($1)', [matchId])

    await db.exec(`reset role; update public.shared_matches
      set session_close_requested_at = now() - interval '11 minutes'
      where id = '${matchId}';`)
    await asUser(coach)
    const status = (
      await db.query<{ status: string }>(
        "select s->>'status' status from jsonb_array_elements(public.list_match_sessions(true)) s where s->>'id' = $1",
        [matchId],
      )
    ).rows[0].status
    expect(status).toBe('in_review')

    await asUser(outsider)
    await expect(db.query('select public.transfer_match_scorer($1)', [matchId])).rejects.toThrow('not possible')
    await asUser(coach)
    const taken = (
      await db.query<{ result: { changed: boolean; previousScorerId: string } }>(
        'select public.transfer_match_scorer($1) result',
        [matchId],
      )
    ).rows[0].result
    expect(taken).toMatchObject({ changed: true, previousScorerId: viewer })
    await db.exec(insertEvent(matchId, coach, 'Coach'))
    await asUser(viewer)
    await expect(db.exec(insertEvent(matchId, viewer, 'Viewer'))).rejects.toThrow('not_scorer')
  })

  it('shares the live state only from the scorer and only with members of the match', async () => {
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    await asUser(coach)
    const matchId = (
      await db.query<{ result: { match_id: string } }>(
        "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() - interval '1 minute')), 'Coach', now() - interval '1 minute') result",
        [gameData],
      )
    ).rows[0].result.match_id
    await asUser(viewer)
    await db.query("select public.join_match_session($1, 'Viewer')", [matchId])
    await asUser(coach)
    await expect(db.query('select public.set_match_live_state($1, $2)', [matchId, { period: 1 }])).rejects.toThrow(
      'not_scorer',
    )
    await db.query('select public.transfer_match_scorer($1)', [matchId])
    await db.query('select public.set_match_live_state($1, $2)', [matchId, { period: 1, players: [] }])
    await db.query('select public.set_match_live_state($1, $2)', [matchId, { period: 2, players: [] }])
    await expect(
      db.query('select public.set_match_live_state($1, $2)', [matchId, { text: 'x'.repeat(70_000) }]),
    ).rejects.toThrow('Invalid live state')

    const readState = async () =>
      (
        await db.query<{ state: { period: number } }>('select state from public.match_live_state where match_id = $1', [
          matchId,
        ])
      ).rows
    await asUser(viewer)
    expect((await readState()).map((row) => row.state.period)).toEqual([2])
    await expect(db.query('select public.set_match_live_state($1, $2)', [matchId, { period: 3 }])).rejects.toThrow(
      'not_scorer',
    )
    await expect(
      db.query('insert into public.match_live_state (match_id, state, updated_by) values ($1, $2, $3)', [
        matchId,
        {},
        viewer,
      ]),
    ).rejects.toThrow('permission denied')
    await asUser(outsider)
    expect(await readState()).toEqual([])
  })

  it('closes after 120 minutes without activity and moves to review', async () => {
    await asUser(coach)
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    const started = (
      await db.query<{ result: { match_id: string } }>(
        "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() - interval '119 minutes')), 'Coach', now() - interval '119 minutes') result",
        [gameData],
      )
    ).rows[0].result
    const statusOf = async () =>
      (
        await db.query<{ status: string }>(
          "select s->>'status' status from jsonb_array_elements(public.list_match_sessions(true)) s where s->>'id' = $1",
          [started.match_id],
        )
      ).rows[0].status
    expect(await statusOf()).toBe('live')
    await db.exec(`reset role; update public.shared_matches
      set created_at = now() - interval '121 minutes',
          session_starts_at = now() - interval '121 minutes'
      where id = '${started.match_id}';`)
    expect(await statusOf()).toBe('closed')
    await db.exec(`reset role; update public.shared_matches
      set created_at = now() - interval '131 minutes',
          session_starts_at = now() - interval '131 minutes'
      where id = '${started.match_id}';`)
    expect(await statusOf()).toBe('in_review')
  })

  it('restarts the inactivity timeout after an active event', async () => {
    await asUser(coach)
    const gameData = {
      teams: [
        { id: 'home', name: 'X12-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      catalogTeamId: 'x12-1',
    }
    const matchId = (
      await db.query<{ result: { match_id: string } }>(
        "select public.create_match_session($1 || jsonb_build_object('matchInfo', jsonb_build_object('startsAt', now() - interval '4 hours')), 'Coach', now() - interval '4 hours') result",
        [gameData],
      )
    ).rows[0].result.match_id
    await db.exec(`reset role; update public.shared_matches
      set created_at = now() - interval '4 hours'
      where id = '${matchId}';`)
    await db.exec(`reset role; insert into public.match_events
      (id, match_id, tracker_id, tracker_name, action_id, event_type, action_data, occurred_at, received_at, counts_as_activity)
      values (gen_random_uuid(), '${matchId}', '${coach}', 'Coach', gen_random_uuid()::text,
        'action_added', '{}', now() - interval '119 minutes', now() - interval '119 minutes', true);`)
    await db.exec(`reset role; update public.match_events
      set counts_as_activity = true
      where match_id = '${matchId}';`)
    const statusOf = async () =>
      (
        await db.query<{ status: string }>(
          "select s->>'status' status from jsonb_array_elements(public.list_match_sessions(true)) s where s->>'id' = $1",
          [matchId],
        )
      ).rows[0].status
    expect(await statusOf()).toBe('live')
    await db.exec(`reset role; update public.match_events
      set received_at = now() - interval '121 minutes'
      where match_id = '${matchId}';`)
    expect(await statusOf()).toBe('closed')
  })

  it('keeps a scheduled session live until Watchtower closes it', async () => {
    await db.exec(`reset role; insert into public.zoebas_schedule
      (id, kind, match_date, start_time, home_team, away_team, status)
      values (
        'still-live',
        'result',
        (now() at time zone 'Europe/Amsterdam' - interval '35 minutes')::date,
        (now() at time zone 'Europe/Amsterdam' - interval '35 minutes')::time,
        'X14-1',
        'Opponent',
        'Live'
      );`)
    await asUser(coach)
    const startsAt = (
      await db.query<{ starts_at: string }>(
        "select (match_date + start_time) at time zone 'Europe/Amsterdam' starts_at from public.zoebas_schedule where id = 'still-live'",
      )
    ).rows[0].starts_at
    const gameData = {
      teams: [
        { id: 'home', name: 'X14-1', color: '#000000' },
        { id: 'away', name: 'Opponent', color: '#000000' },
      ],
      players: [],
      matchInfo: { startsAt },
    }
    const created = (
      await db.query<{ result: { match_id: string } }>(
        "select public.open_schedule_session('still-live', $1, 'Coach') result",
        [gameData],
      )
    ).rows[0].result
    const statusOf = () =>
      db
        .query<{ status: string }>(
          "select s->>'status' status from jsonb_array_elements(public.list_match_sessions(true)) s where s->>'id' = $1",
          [created.match_id],
        )
        .then(({ rows }) => rows[0].status)
    expect(await statusOf()).toBe('live')
    await db.exec(`reset role; update public.zoebas_schedule set status = 'In progress' where id = 'still-live';`)
    expect(await statusOf()).toBe('live')
    await db.exec(`reset role; update public.zoebas_schedule set status = 'Final' where id = 'still-live';`)
    expect(await statusOf()).toBe('live')
  })

  it('removes direct coach administration', async () => {
    await asUser(coach)
    await expect(db.query('select public.admin_dashboard()')).rejects.toThrow('permission denied')
    await expect(
      db.query("select public.set_team_coach('x12-1', 'new@test.dev', array['finalise_review'])"),
    ).rejects.toThrow('permission denied')

    await asUser(viewer)
    await expect(db.query('select public.remove_team_coach($1, $2)', ['x12-1', coach])).rejects.toThrow(
      'permission denied',
    )

    await asUser(outsider)
    await expect(db.query('select public.is_platform_admin()')).rejects.toThrow('permission denied')
  })
})
