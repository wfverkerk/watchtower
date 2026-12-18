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

create or replace function public.join_match_session(p_match_id uuid, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.shared_matches%rowtype;
  v_name text := nullif(trim(p_display_name), '');
begin
  if auth.uid() is null then raise exception 'Sign in before joining a match'; end if;
  if v_name is null or length(v_name) > 60 then raise exception 'Display name must contain 1 to 60 characters'; end if;
  select * into v_match from public.shared_matches where id = p_match_id for update;
  if not found or v_match.session_starts_at is null then raise exception 'Unknown session'; end if;
  if public.session_status(v_match.id) not in ('open', 'live') then raise exception 'Session is closed'; end if;
  insert into public.shared_match_members (match_id, user_id, display_name)
    values (v_match.id, auth.uid(), v_name)
    on conflict (match_id, user_id) do update set display_name = excluded.display_name;
  return jsonb_build_object('match_id', v_match.id, 'game_data', v_match.game_data);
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
  v_closing timestamptz;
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
  return 'live';
end;
$$;
