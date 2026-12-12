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
  if lower(s.status) in ('final', 'cancelled') then raise exception 'Scheduled game is already finished'; end if;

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

revoke all on function public.open_schedule_session(text, jsonb, text) from public;
grant execute on function public.open_schedule_session(text, jsonb, text) to authenticated;
