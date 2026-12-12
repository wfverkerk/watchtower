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
  v_closing := v_auto_close;

  if now() >= v_closing + interval '10 minutes' then return 'in_review'; end if;
  if now() >= v_closing then return 'closed'; end if;
  return 'live';
end;
$$;
