alter table public.zoebas_schedule
  add column latitude double precision,
  add column longitude double precision,
  add constraint zoebas_schedule_latitude_check check (latitude between -90 and 90),
  add constraint zoebas_schedule_longitude_check check (longitude between -180 and 180);

alter table public.shared_matches
  add column scorer_location_verified_at timestamp with time zone,
  add column scorer_role_released boolean not null default false;

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamp with time zone not null default now()
);

insert into public.app_settings (key, value)
values ('match_location_restriction', '{"enabled": true, "maxDistanceMetres": 100}'::jsonb);

create or replace function public.match_location_policy() returns jsonb
language sql stable
set search_path to ''
as $$
  select coalesce(
    (select value from public.app_settings where key = 'match_location_restriction'),
    '{"enabled": true, "maxDistanceMetres": 100}'::jsonb
  );
$$;

create or replace function public.assert_match_scorer_location(
  p_match_id uuid,
  p_latitude double precision,
  p_longitude double precision
) returns boolean
language plpgsql stable security definer
set search_path to ''
as $$
declare
  v_schedule_id text;
  v_schedule public.zoebas_schedule%rowtype;
  v_a double precision;
  v_distance_metres double precision;
  v_policy jsonb := public.match_location_policy();
  v_max_distance_metres double precision;
begin
  if coalesce((v_policy->>'enabled')::boolean, true) = false then return false; end if;
  select schedule_game_id into v_schedule_id from public.shared_matches where id = p_match_id;
  if not found or v_schedule_id is null then return false; end if;
  select * into v_schedule from public.zoebas_schedule where id = v_schedule_id;
  if not found or v_schedule.latitude is null or v_schedule.longitude is null then
    raise exception 'Match location is unavailable; scoring cannot be enabled';
  end if;
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'A current match location is required to score this match';
  end if;
  v_a := sin(radians(p_latitude - v_schedule.latitude) / 2) ^ 2
    + cos(radians(v_schedule.latitude)) * cos(radians(p_latitude))
      * sin(radians(p_longitude - v_schedule.longitude) / 2) ^ 2;
  v_distance_metres := 6371000 * 2 * atan2(sqrt(greatest(0, least(1, v_a))), sqrt(greatest(0, 1 - v_a)));
  v_max_distance_metres := greatest(1, least(10000, coalesce((v_policy->>'maxDistanceMetres')::double precision, 100)));
  if v_distance_metres > v_max_distance_metres then
    raise exception 'You must be within % metres of the match location to score this match', v_max_distance_metres::integer;
  end if;
  return true;
end;
$$;

create or replace function public.transfer_match_scorer(
  p_match_id uuid,
  p_latitude double precision,
  p_longitude double precision
) returns jsonb
language plpgsql security definer
set search_path to ''
as $$
declare
  v public.shared_matches%rowtype;
  v_current uuid;
  v_location_required boolean;
  v_location_error text;
begin
  if auth.uid() is null then raise exception 'Sign in before taking over'; end if;
  select * into v from public.shared_matches where id = p_match_id for update;
  if not found then raise exception 'Unknown match'; end if;
  if not exists (
    select 1 from public.shared_match_members where match_id = p_match_id and user_id = auth.uid()
  ) then
    raise exception 'Match membership required';
  end if;

  begin
    v_location_required := public.assert_match_scorer_location(p_match_id, p_latitude, p_longitude);
  exception when others then
    if v.scorer_id = auth.uid() then
      get stacked diagnostics v_location_error = message_text;
      update public.shared_matches
        set scorer_id = null, scorer_since = null, scorer_location_verified_at = null, scorer_role_released = true
        where id = p_match_id;
      return jsonb_build_object(
        'scorerId', null, 'previousScorerId', auth.uid(), 'changed', false,
        'released', true, 'reason', v_location_error
      );
    end if;
    raise;
  end;

  v_current := coalesce(v.scorer_id, v.live_tracker_id, v.owner_id);
  if v.scorer_id = auth.uid() then
    update public.shared_matches
      set scorer_location_verified_at = case when v_location_required then now() else null end
        , scorer_role_released = false
      where id = p_match_id;
    return jsonb_build_object('scorerId', auth.uid(), 'previousScorerId', auth.uid(), 'changed', false);
  end if;
  if v_current <> auth.uid() and not public.match_can_take_over(p_match_id) then
    raise exception 'Taking over is not possible for this match';
  end if;
  if v.scorer_id is null and not v.scorer_role_released and (
    exists (select 1 from public.match_events where match_id = p_match_id and tracker_id <> v_current)
    or exists (select 1 from public.match_scorer_snapshots where match_id = p_match_id and tracker_id <> v_current)
  ) then
    raise exception 'This match already has registrations from several scorers';
  end if;
  update public.shared_matches
    set scorer_id = auth.uid(), live_tracker_id = auth.uid(), scorer_since = now(),
      scorer_location_verified_at = case when v_location_required then now() else null end,
      scorer_role_released = false
    where id = p_match_id;
  return jsonb_build_object('scorerId', auth.uid(), 'previousScorerId', v_current, 'changed', true);
end;
$$;

create or replace function public.transfer_match_scorer(p_match_id uuid) returns jsonb
language plpgsql security definer
set search_path to ''
as $$
begin
  return public.transfer_match_scorer(p_match_id, null, null);
end;
$$;

revoke all on function public.transfer_match_scorer(uuid, double precision, double precision) from public;
revoke all on function public.transfer_match_scorer(uuid) from public;
grant execute on function public.transfer_match_scorer(uuid, double precision, double precision) to authenticated;
grant execute on function public.transfer_match_scorer(uuid) to authenticated;

create or replace function public.verify_match_scorer_location(
  p_match_id uuid,
  p_latitude double precision,
  p_longitude double precision
) returns jsonb
language plpgsql security definer
set search_path to ''
as $$
declare
  v_match public.shared_matches%rowtype;
  v_location_required boolean;
  v_location_error text;
begin
  select * into v_match from public.shared_matches where id = p_match_id;
  if not found or v_match.scorer_id is distinct from auth.uid() then
    raise exception 'Only the scorer can verify the match location';
  end if;
  if v_match.schedule_game_id is null
    or coalesce((public.match_location_policy()->>'enabled')::boolean, true) = false then
    return jsonb_build_object('required', false, 'verified', true, 'released', false);
  end if;
  if (p_latitude is null or p_longitude is null)
    and v_match.scorer_location_verified_at >= now() - interval '30 seconds' then
    return jsonb_build_object('required', true, 'verified', true, 'released', false);
  end if;
  if p_latitude is null or p_longitude is null then
    return jsonb_build_object('required', true, 'verified', false, 'released', false);
  end if;
  begin
    v_location_required := public.assert_match_scorer_location(p_match_id, p_latitude, p_longitude);
  exception when others then
    get stacked diagnostics v_location_error = message_text;
    update public.shared_matches
      set scorer_id = null, scorer_since = null, scorer_location_verified_at = null, scorer_role_released = true
      where id = p_match_id;
    return jsonb_build_object(
      'required', true, 'verified', false, 'released', true, 'reason', v_location_error
    );
  end;
  if v_location_required then
    update public.shared_matches set scorer_location_verified_at = now() where id = p_match_id;
  end if;
  return jsonb_build_object('required', v_location_required, 'verified', true, 'released', false);
end;
$$;

revoke all on function public.verify_match_scorer_location(uuid, double precision, double precision) from public;
revoke all on function public.assert_match_scorer_location(uuid, double precision, double precision) from public;
grant execute on function public.verify_match_scorer_location(uuid, double precision, double precision) to authenticated;

create or replace function public.assert_match_scorer(p_match_id uuid, p_tracker_id uuid) returns void
language plpgsql security definer
set search_path to ''
as $$
declare
  v public.shared_matches%rowtype;
begin
  select * into v from public.shared_matches where id = p_match_id;
  if v.scorer_id is not null and v.scorer_id is distinct from p_tracker_id then
    raise exception 'not_scorer: only the scorer of this match can register actions';
  end if;
  if coalesce((public.match_location_policy()->>'enabled')::boolean, true)
    and v.schedule_game_id is not null
    and (v.scorer_location_verified_at is null or v.scorer_location_verified_at < now() - interval '30 seconds') then
    raise exception 'A fresh match location is required to register actions';
  end if;
end;
$$;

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
    select 1 from public.shared_match_members where match_id = p_match_id and user_id = auth.uid()
  ) then return false; end if;
  if coalesce(v.scorer_id, v.live_tracker_id, v.owner_id) = auth.uid() then return false; end if;

  v_status := public.session_status(p_match_id);
  if v_status = 'in_review' then return public.session_is_coach(p_match_id); end if;
  if v_status is null or v_status in ('open', 'live') then
    if v.scorer_role_released then return v.finished_at is null; end if;
    return v.scorer_id is null
      and v.finished_at is null
      and not (
        exists (
          select 1 from public.match_events
          where match_id = p_match_id and tracker_id = coalesce(v.live_tracker_id, v.owner_id)
        )
        or exists (
          select 1 from public.match_scorer_snapshots
          where match_id = p_match_id and tracker_id = coalesce(v.live_tracker_id, v.owner_id)
        )
      );
  end if;
  return false;
end;
$$;

create or replace function public.release_match_scorer(p_match_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare v_match public.shared_matches%rowtype;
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
    set scorer_id = null, scorer_since = null, scorer_location_verified_at = null, scorer_role_released = true
    where id = p_match_id;
  return jsonb_build_object('released', true, 'previousScorerId', auth.uid());
end;
$$;

grant select on table public.app_settings to anon, authenticated;
revoke all on function public.match_location_policy() from public;
grant execute on function public.match_location_policy() to anon, authenticated;
