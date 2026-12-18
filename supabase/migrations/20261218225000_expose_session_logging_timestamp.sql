create or replace function public.list_match_sessions(p_include_closed boolean default false) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'scheduleId', m.schedule_game_id,
    'startsAt', m.session_starts_at,
    'loggingStartedAt', m.created_at,
    'status', s.status,
    'teams', (select jsonb_agg(jsonb_build_object('id', t->'id', 'name', t->'name', 'color', t->'color') order by ordinal)
      from jsonb_array_elements(m.game_data->'teams') with ordinality as item(t, ordinal)),
    'homeScore', coalesce((select sum((a->>'value')::int) from public.match_scorer_snapshots sn
      cross join lateral jsonb_array_elements(coalesce(sn.snapshot->'actions', '[]'::jsonb)) a
      where sn.match_id = m.id and sn.tracker_id = m.live_tracker_id and a->>'type' = 'score'
        and a->>'teamId' = m.game_data->'teams'->0->>'id'), 0),
    'awayScore', coalesce((select sum((a->>'value')::int) from public.match_scorer_snapshots sn
      cross join lateral jsonb_array_elements(coalesce(sn.snapshot->'actions', '[]'::jsonb)) a
      where sn.match_id = m.id and sn.tracker_id = m.live_tracker_id and a->>'type' = 'score'
        and a->>'teamId' = m.game_data->'teams'->1->>'id'), 0),
    'canClose', auth.uid() = m.owner_id or public.session_is_coach(m.id),
    'canReview', public.session_has_right(m.id, 'finalise_review'),
    'closed', s.status not in ('open', 'live')
  ) order by m.session_starts_at), '[]'::jsonb)
  from public.shared_matches m
  cross join lateral (select public.session_status(m.id) as status) s
  where m.session_starts_at is not null
    and (p_include_closed or s.status in ('open', 'live'));
$$;
