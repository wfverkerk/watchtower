create or replace function public.match_can_take_over(p_match_id uuid) returns boolean
language plpgsql stable security definer
set search_path to ''
as $$
declare
  v public.shared_matches%rowtype;
  v_status text;
begin
  if auth.uid() is null then return false; end if;
  select * into v from public.shared_matches where id = p_match_id;
  if not found then return false; end if;
  if not exists (
    select 1
    from public.shared_match_members
    where match_id = p_match_id and user_id = auth.uid()
  ) then
    return false;
  end if;
  if coalesce(v.scorer_id, v.live_tracker_id, v.owner_id) = auth.uid() then return false; end if;

  v_status := public.session_status(p_match_id);
  if v_status = 'in_review' then
    return public.session_is_coach(p_match_id);
  end if;
  if v_status is null or v_status in ('open', 'live') then
    return v.scorer_id is null
      and v.finished_at is null
      and not (
        exists (
          select 1
          from public.match_events
          where match_id = p_match_id and tracker_id = coalesce(v.live_tracker_id, v.owner_id)
        )
        or exists (
          select 1
          from public.match_scorer_snapshots
          where match_id = p_match_id and tracker_id = coalesce(v.live_tracker_id, v.owner_id)
        )
      );
  end if;
  return false;
end;
$$;

create or replace function public.match_select_official_scorer(p_match_id uuid, p_tracker_id uuid) returns void
language plpgsql security definer
set search_path to ''
as $$
declare
  v_scorer uuid;
  v_live_scorer uuid;
begin
  if not exists (
    select 1
    from public.shared_match_members
    where match_id = p_match_id and user_id = auth.uid()
  ) then
    raise exception 'Match membership required';
  end if;
  select scorer_id, coalesce(live_tracker_id, owner_id)
    into v_scorer, v_live_scorer
    from public.shared_matches where id = p_match_id for update;
  if not found then raise exception 'Unknown match'; end if;
  if auth.uid() is null
     or p_tracker_id <> auth.uid()
     or coalesce(v_scorer, v_live_scorer) <> auth.uid() then
    raise exception 'Only the scorer of this match can be the official scorer';
  end if;
  if not exists (
    select 1
    from public.match_scorer_snapshots
    where match_id = p_match_id and tracker_id = p_tracker_id
  ) then
    raise exception 'Selected scorer has not synchronized a snapshot';
  end if;
  if exists (
    select 1
    from public.statistics_matches m
    join public.match_scorer_snapshots s
      on s.match_id = m.match_id and s.tracker_id = p_tracker_id
    where m.match_id = p_match_id
      and s.snapshot->>'catalogTeamId' is not null
      and s.snapshot->>'catalogTeamId' <> m.team_id
  ) then
    raise exception 'The selected scorer recorded a different team';
  end if;
  update public.shared_matches set official_tracker_id = p_tracker_id
    where id = p_match_id and finished_at is not null;
  if not found then raise exception 'Match has not been finished'; end if;
end;
$$;

create or replace function public.save_zoebas_jersey_numbers(p_team_id text, p_changes jsonb) returns void
language plpgsql security definer
set search_path to ''
as $$
declare
  names text[];
  change jsonb;
  v_position integer;
  seen_positions integer[] := '{}';
  current_number text;
  current_name text;
begin
  if not public.statistics_is_coach(p_team_id) then
    raise exception 'Coach access required';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 100 then
    raise exception 'Invalid jersey changes';
  end if;
  select player_names into names from public.zoebas_teams where id = p_team_id for update;
  if not found then raise exception 'Unknown team'; end if;

  for change in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(change) <> 'object'
       or jsonb_typeof(change->'position') is distinct from 'number'
       or (change->>'position') !~ '^[1-9][0-9]{0,2}$'
       or jsonb_typeof(change->'name') is distinct from 'string'
       or coalesce(jsonb_typeof(change->'expected'), 'missing') not in ('string', 'null')
       or coalesce(jsonb_typeof(change->'number'), 'missing') not in ('string', 'null')
       or (change->>'expected' is not null and change->>'expected' !~ '^[0-9]{1,2}$')
       or (change->>'number' is not null and change->>'number' !~ '^[0-9]{1,2}$') then
      raise exception 'Invalid jersey change';
    end if;
    v_position := (change->>'position')::integer;
    if v_position = any(seen_positions) then raise exception 'Duplicate player position'; end if;
    seen_positions := array_append(seen_positions, v_position);
    if names[v_position] is distinct from change->>'name' then
      raise exception 'Catalog player has changed';
    end if;
    select player_name, jersey_number into current_name, current_number
      from public.zoebas_jersey_numbers
      where team_id = p_team_id and player_position = v_position;
    if current_name is distinct from names[v_position] then current_number := null; end if;
    if current_number is distinct from change->>'expected' then
      raise exception 'Jersey number has changed; reload and try again';
    end if;
    if change->>'number' is null then
      delete from public.zoebas_jersey_numbers where team_id = p_team_id and player_position = v_position;
    else
      insert into public.zoebas_jersey_numbers (team_id, player_position, player_name, jersey_number)
      values (p_team_id, v_position, names[v_position], change->>'number')
      on conflict (team_id, player_position) do update
        set player_name = excluded.player_name, jersey_number = excluded.jersey_number;
    end if;
  end loop;
end;
$$;

revoke all on function public.save_zoebas_jersey_numbers(text, jsonb) from anon;
grant execute on function public.save_zoebas_jersey_numbers(text, jsonb) to authenticated;

create or replace function public.statistics_finish_match(p_match_id uuid, p_team_id text, p_tracker_id uuid) returns void
language plpgsql security definer
set search_path to ''
as $$
declare
  v_scorer uuid;
  v_live_scorer uuid;
begin
  if not public.statistics_can_read(p_team_id) then raise exception 'Team access required'; end if;
  if auth.uid() is null or auth.uid() <> p_tracker_id then
    raise exception 'Only the scorer of this match can be the official scorer';
  end if;
  if not exists (select 1 from public.shared_match_members where match_id = p_match_id and user_id = auth.uid()) then
    raise exception 'Match membership required';
  end if;
  select scorer_id, coalesce(live_tracker_id, owner_id)
    into v_scorer, v_live_scorer
    from public.shared_matches where id = p_match_id for update;
  if not found then raise exception 'Unknown match'; end if;
  if coalesce(v_scorer, v_live_scorer) <> auth.uid() then
    raise exception 'Only the scorer of this match can be the official scorer';
  end if;
  if not exists (select 1 from public.match_scorer_snapshots where match_id = p_match_id and tracker_id = p_tracker_id) then
    raise exception 'Selected scorer has not synchronized a snapshot';
  end if;
  if exists (
    select 1
    from public.match_scorer_snapshots
    where match_id = p_match_id and tracker_id = p_tracker_id
      and snapshot->>'catalogTeamId' is not null
      and snapshot->>'catalogTeamId' <> p_team_id
  ) then
    raise exception 'The selected team does not match the game';
  end if;
  if exists (select 1 from public.statistics_matches where match_id = p_match_id and team_id <> p_team_id) then
    raise exception 'The game is already linked to a different team';
  end if;
  update public.shared_matches set finished_at = coalesce(finished_at, now()), official_tracker_id = p_tracker_id
    where id = p_match_id;
  insert into public.statistics_matches (team_id, match_id) values (p_team_id, p_match_id) on conflict do nothing;
end;
$$;
