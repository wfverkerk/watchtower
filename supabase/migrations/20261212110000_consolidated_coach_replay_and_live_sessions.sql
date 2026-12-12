-- This file consolidates all changes after the 20261206 baseline.
-- It is safe to run again on databases where the former individual migrations were already applied.

alter table public.zoebas_schedule
  add column if not exists competition_id integer,
  add column if not exists home_team_guid text,
  add column if not exists away_team_guid text,
  add column if not exists home_position integer,
  add column if not exists away_position integer,
  add column if not exists position_week date;

create table if not exists public.video_replay_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token uuid not null unique,
  expires_at timestamptz not null
);

alter table public.video_replay_access enable row level security;

create or replace function public.unlock_video_replay(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token uuid := gen_random_uuid();
  v_expires_at timestamptz := now() + interval '30 days';
begin
  if auth.uid() is null then raise exception 'Sign in before unlocking video replay'; end if;
  if p_password is null
    or encode(pg_catalog.sha256(convert_to(p_password, 'UTF8')), 'hex')
      <> '1eaf82469582bb6b30d0ae9e30cfd6daa157a62e3f828183c6894fbef6269759' then
    raise exception 'Invalid video replay password';
  end if;
  insert into public.video_replay_access (user_id, token, expires_at)
  values (auth.uid(), v_token, v_expires_at)
  on conflict (user_id) do update
  set token = excluded.token, expires_at = excluded.expires_at;
  return jsonb_build_object('token', v_token, 'expiresAt', v_expires_at);
end;
$$;

create or replace function public.open_video_replay_session(
  p_token uuid,
  p_game_data jsonb,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_starts_at timestamptz := now();
  v_result jsonb;
begin
  if auth.uid() is null
    or not exists (
      select 1 from public.video_replay_access
      where user_id = auth.uid() and token = p_token and expires_at > now()
    ) then
    raise exception 'Video replay access is locked';
  end if;
  if p_game_data is null or jsonb_typeof(p_game_data) <> 'object' then
    raise exception 'Invalid replay game';
  end if;
  v_result := public.create_match_session(
    p_game_data || jsonb_build_object(
      'matchInfo', coalesce(p_game_data->'matchInfo', '{}'::jsonb)
        || jsonb_build_object('startsAt', to_jsonb(v_starts_at), 'kind', 'video_replay'),
      'actions', '[]'::jsonb,
      'players', '[]'::jsonb
    ),
    p_display_name,
    v_starts_at
  );
  return v_result;
end;
$$;

create or replace function public.open_schedule_session(p_schedule_id text, p_game_data jsonb, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.zoebas_schedule%rowtype;
  v_schedule_id text := p_schedule_id;
  v_starts timestamptz;
  v_existing uuid;
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in before opening a session'; end if;
  select * into s from public.zoebas_schedule where id = p_schedule_id;
  if not found then
    select * into s from public.zoebas_schedule
    where match_date = (p_game_data->'matchInfo'->>'date')::date
      and to_char(start_time, 'HH24:MI') = p_game_data->'matchInfo'->>'startTime'
      and home_team = p_game_data->'teams'->0->>'name'
      and away_team = p_game_data->'teams'->1->>'name'
    order by match_date desc
    limit 1;
    if found then v_schedule_id := s.id; end if;
  end if;
  if not found then raise exception 'Unknown scheduled game'; end if;
  if lower(s.status) in ('final', 'finished', 'cancelled') then
    raise exception 'Scheduled game is already finished';
  end if;

  v_starts := (s.match_date + s.start_time) at time zone 'Europe/Amsterdam';
  if now() < v_starts - interval '15 minutes' then raise exception 'Session has not opened yet'; end if;
  if (p_game_data->'teams'->0->>'name') is distinct from s.home_team
    or (p_game_data->'teams'->1->>'name') is distinct from s.away_team then
    raise exception 'Teams do not match the schedule';
  end if;

  select id into v_existing from public.shared_matches where schedule_game_id = v_schedule_id;
  if v_existing is null then
    begin
      v_result := public.create_match_session(
        p_game_data || jsonb_build_object('matchInfo',
          coalesce(p_game_data->'matchInfo', '{}'::jsonb) || jsonb_build_object('startsAt', to_jsonb(v_starts))),
        p_display_name, v_starts);
      update public.shared_matches set schedule_game_id = v_schedule_id
        where id = (v_result->>'match_id')::uuid;
      return v_result;
    exception when unique_violation then
      null;
    end;
    select id into v_existing from public.shared_matches where schedule_game_id = v_schedule_id;
  end if;
  return public.join_match_session(v_existing, p_display_name);
end;
$$;

create or replace function public.session_status(p_match_id uuid) returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.shared_matches%rowtype;
  v_last timestamptz;
  v_auto_close timestamptz;
  v_closing timestamptz;
  v_schedule_status text;
begin
  select * into v from public.shared_matches where id = p_match_id;
  if not found or v.session_starts_at is null then return null; end if;
  if v.review_status = 'final' then return 'final'; end if;
  if v.session_close_requested_at is not null or v.session_closed_at is not null then
    v_closing := least(v.session_close_requested_at, v.session_closed_at);
    if now() >= v_closing + interval '10 minutes' then return 'in_review'; end if;
    return 'closed';
  end if;
  if now() < v.session_starts_at then return 'open'; end if;

  if v.schedule_game_id is not null then
    select lower(status) into v_schedule_status
    from public.zoebas_schedule
    where id = v.schedule_game_id;
    if coalesce(v_schedule_status, '') not in ('final', 'finished', 'cancelled') then
      return 'live';
    end if;
  end if;

  select max(received_at) into v_last from public.match_events
    where match_id = p_match_id and counts_as_activity;
  v_auto_close := least(
    v.session_starts_at + interval '180 minutes',
    greatest(v.session_starts_at, coalesce(v_last, v.session_starts_at)) + interval '30 minutes'
  );
  if now() >= v_auto_close + interval '10 minutes' then return 'in_review'; end if;
  if now() >= v_auto_close then return 'closed'; end if;
  return 'live';
end;
$$;

create or replace function public.release_match_scorer(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.shared_matches%rowtype;
begin
  select * into v_match from public.shared_matches where id = p_match_id for update;
  if not found then raise exception 'Unknown match'; end if;
  if auth.uid() is null or v_match.scorer_id is distinct from auth.uid() then
    raise exception 'Only the current scorer can stop scoring';
  end if;
  if public.session_status(p_match_id) not in ('open', 'live') then
    raise exception 'The scorer role can only be released during an open game';
  end if;
  update public.shared_matches
  set scorer_id = null, scorer_since = null
  where id = p_match_id;
  return jsonb_build_object('released', true, 'previousScorerId', auth.uid());
end;
$$;

revoke all on table public.video_replay_access from public, anon, authenticated;
revoke all on function public.unlock_video_replay(text) from public;
revoke all on function public.open_video_replay_session(uuid, jsonb, text) from public;
revoke all on function public.open_schedule_session(text, jsonb, text) from public;
revoke all on function public.release_match_scorer(uuid) from public;
grant execute on function public.unlock_video_replay(text) to authenticated;
grant execute on function public.open_video_replay_session(uuid, jsonb, text) to authenticated;
grant execute on function public.open_schedule_session(text, jsonb, text) to authenticated;
grant execute on function public.release_match_scorer(uuid) to authenticated;

revoke execute on function public.admin_dashboard() from authenticated;
revoke execute on function public.is_platform_admin() from authenticated;
revoke execute on function public.set_team_coach(text, text, text[]) from authenticated;
revoke execute on function public.remove_team_coach(text, uuid) from authenticated;
revoke execute on function public.set_session_final(uuid) from authenticated;
revoke execute on function public.statistics_save_player(text, uuid, text, text, boolean) from authenticated;
