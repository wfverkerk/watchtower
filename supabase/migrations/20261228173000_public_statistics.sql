create or replace function public.statistics_my_teams() returns jsonb
language sql stable security definer
set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'name', z.name,
    'isCoach', public.statistics_is_coach(t.id)
  ) order by z.sort_order), '[]'::jsonb)
  from public.statistics_teams t
  join public.zoebas_teams z on z.id = t.id
$$;

create or replace function public.statistics_roster(p_team_id text) returns jsonb
language plpgsql stable security definer
set search_path to ''
as $$
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'jerseyNumber', p.jersey_number,
      'isPrivate', p.is_private,
      'name', case when p.is_private then
        case when public.statistics_is_coach(p_team_id) then n.name else null end
        else p.public_name end
    ) order by nullif(p.jersey_number, '')::integer nulls last, p.id), '[]'::jsonb)
    from public.statistics_players p
    left join public.statistics_private_names n on n.player_id = p.id
    where p.team_id = p_team_id
  );
end;
$$;

create or replace function public.statistics_history(p_team_id text) returns jsonb
language plpgsql stable security definer
set search_path to ''
as $$
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'finishedAt', m.finished_at,
      'trackerId', m.official_tracker_id,
      'snapshot', s.snapshot,
      'snapshotUpdatedAt', s.updated_at,
      'practice', coalesce(m.game_data->'matchInfo'->>'kind', '') = 'practice',
      'teamClubs', coalesce((select jsonb_object_agg(team->>'id', team->>'club')
        from jsonb_array_elements(m.game_data->'teams') team
        where jsonb_typeof(team->'club') = 'string'), '{}'::jsonb),
      'canEdit', exists (
        select 1
        from public.shared_match_members member
        where member.match_id = m.id and member.user_id = auth.uid()
      ),
      'links', coalesce((select jsonb_object_agg(l.local_player_id, l.player_id)
        from public.statistics_player_links l
        where l.team_id = p_team_id and l.match_id = m.id and l.tracker_id = m.official_tracker_id), '{}'::jsonb),
      'contributions', coalesce((select jsonb_agg(jsonb_build_object(
          'trackerId', c.tracker_id,
          'trackerName', c.tracker_name,
          'actions', c.actions
        ) order by c.tracker_id)
        from (
          select e.tracker_id, max(e.tracker_name) tracker_name, jsonb_agg(e.action_data order by e.sequence_id) actions
          from (
            select distinct on (tracker_id, action_id)
              tracker_id, tracker_name, event_type, action_data, sequence_id
            from public.match_events
            where match_id = m.id and tracker_id <> m.official_tracker_id
            order by tracker_id, action_id, sequence_id desc
          ) e
          where e.event_type <> 'action_removed'
          group by e.tracker_id
        ) c), '[]'::jsonb),
      'scoreLinks', coalesce((select jsonb_agg(jsonb_build_object(
          'contributorId', k.contributor_id,
          'contributorActionId', k.contributor_action_id,
          'mode', k.mode,
          'sourceActionId', k.source_action_id))
        from public.match_score_links k
        where k.match_id = m.id and k.source_tracker_id = m.official_tracker_id), '[]'::jsonb)
    ) order by coalesce(s.snapshot->>'matchDate', m.finished_at::date::text) desc, m.finished_at desc), '[]'::jsonb)
    from public.statistics_matches sm
    join public.shared_matches m on m.id = sm.match_id
    left join public.match_scorer_snapshots s
      on s.match_id = m.id and s.tracker_id = m.official_tracker_id
    where sm.team_id = p_team_id and m.finished_at is not null
  );
end;
$$;

create or replace function public.statistics_finish_match(
  p_match_id uuid,
  p_team_id text,
  p_tracker_id uuid
) returns void
language plpgsql security definer
set search_path to ''
as $$
declare
  v_scorer uuid;
  v_live_scorer uuid;
begin
  if auth.uid() is null or auth.uid() <> p_tracker_id then
    raise exception 'Only the scorer of this match can be the official scorer';
  end if;
  if not exists (
    select 1 from public.shared_match_members where match_id = p_match_id and user_id = auth.uid()
  ) then
    raise exception 'Match membership required';
  end if;
  select scorer_id, coalesce(live_tracker_id, owner_id)
    into v_scorer, v_live_scorer
    from public.shared_matches where id = p_match_id for update;
  if not found then raise exception 'Unknown match'; end if;
  if coalesce(v_scorer, v_live_scorer) <> auth.uid() then
    raise exception 'Only the scorer of this match can be the official scorer';
  end if;
  if not exists (
    select 1 from public.match_scorer_snapshots
    where match_id = p_match_id and tracker_id = p_tracker_id
  ) then
    raise exception 'Selected scorer has not synchronized a snapshot';
  end if;
  if exists (
    select 1
    from public.match_scorer_snapshots
    where match_id = p_match_id
      and tracker_id = p_tracker_id
      and snapshot->>'catalogTeamId' is not null
      and snapshot->>'catalogTeamId' <> p_team_id
  ) then
    raise exception 'The selected team does not match the game';
  end if;
  if exists (
    select 1 from public.statistics_matches where match_id = p_match_id and team_id <> p_team_id
  ) then
    raise exception 'The game is already linked to a different team';
  end if;
  update public.shared_matches
    set finished_at = coalesce(finished_at, now()), official_tracker_id = p_tracker_id
    where id = p_match_id;
  insert into public.statistics_matches (team_id, match_id)
    values (p_team_id, p_match_id)
    on conflict do nothing;
end;
$$;

create or replace function public.statistics_link_player(
  p_team_id text,
  p_match_id uuid,
  p_tracker_id uuid,
  p_local_player_id text,
  p_player_id uuid
) returns void
language plpgsql security definer
set search_path to ''
as $$
begin
  if not exists (
    select 1 from public.shared_match_members where match_id = p_match_id and user_id = auth.uid()
  ) then
    raise exception 'Match membership required';
  end if;
  if not exists (
    select 1
    from public.match_scorer_snapshots s,
      jsonb_array_elements(s.snapshot->'players') p
    where s.match_id = p_match_id
      and s.tracker_id = p_tracker_id
      and p->>'id' = p_local_player_id
      and p->>'teamId' = 'home'
      and p->>'isCoach' = 'false'
  ) then
    raise exception 'Unknown match player';
  end if;
  if p_player_id is null then
    delete from public.statistics_player_links
    where team_id = p_team_id
      and match_id = p_match_id
      and tracker_id = p_tracker_id
      and local_player_id = p_local_player_id;
  else
    insert into public.statistics_player_links (
      team_id, match_id, tracker_id, local_player_id, player_id
    ) values (
      p_team_id, p_match_id, p_tracker_id, p_local_player_id, p_player_id
    )
    on conflict (team_id, match_id, tracker_id, local_player_id)
    do update set player_id = excluded.player_id;
  end if;
end;
$$;

grant execute on function public.statistics_my_teams() to anon;
grant execute on function public.statistics_roster(text) to anon;
grant execute on function public.statistics_history(text) to anon;

drop function public.statistics_join_team(text);
drop function public.statistics_can_read(text);
drop table public.statistics_team_members;
alter table public.statistics_teams drop column access_code;

create or replace function public.completed_match_report(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'id', m.id,
    'finishedAt', m.finished_at,
    'trackerId', m.official_tracker_id,
    'gameData', public.redact_private_match_players(m.game_data),
    'snapshot', jsonb_build_object(
      'players', s.snapshot->'players',
      'actions', s.snapshot->'actions',
      'timeline', s.snapshot->'timeline'
    ),
    'contributions', coalesce((select jsonb_agg(jsonb_build_object(
        'trackerId', c.tracker_id,
        'trackerName', c.tracker_name,
        'actions', c.actions) order by c.tracker_id)
      from (
        select e.tracker_id, max(e.tracker_name) tracker_name, jsonb_agg(e.action_data order by e.sequence_id) actions
        from (
          select distinct on (tracker_id, action_id)
            tracker_id, tracker_name, event_type, action_data, sequence_id
          from public.match_events
          where match_id = m.id and tracker_id <> m.official_tracker_id
          order by tracker_id, action_id, sequence_id desc
        ) e
        where e.event_type <> 'action_removed'
        group by e.tracker_id
      ) c), '[]'::jsonb),
    'scoreLinks', coalesce((select jsonb_agg(jsonb_build_object(
        'contributorId', k.contributor_id,
        'contributorActionId', k.contributor_action_id,
        'mode', k.mode,
        'sourceActionId', k.source_action_id))
      from public.match_score_links k
      where k.match_id = m.id and k.source_tracker_id = m.official_tracker_id), '[]'::jsonb)
  ) into v_result
  from public.shared_matches m
  join public.match_scorer_snapshots s
    on s.match_id = m.id and s.tracker_id = m.official_tracker_id
  where m.id = p_match_id and m.finished_at is not null;

  return v_result;
end;
$$;

grant execute on function public.completed_match_report(uuid) to anon;
