create or replace function public.completed_match_report(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select jsonb_build_object(
    'id', m.id,
    'finishedAt', m.finished_at,
    'trackerId', m.official_tracker_id,
    'gameData', public.redact_private_match_players(m.game_data),
    'snapshot', jsonb_build_object(
      'players', s.snapshot->'players',
      'actions', s.snapshot->'actions'
    ),
    'contributions', coalesce((select jsonb_agg(jsonb_build_object(
        'trackerId', c.tracker_id,
        'trackerName', c.tracker_name,
        'actions', c.actions) order by c.tracker_id)
      from (
        select e.tracker_id, max(e.tracker_name) tracker_name, jsonb_agg(e.action_data order by e.sequence_id) actions
        from (
          select distinct on (tracker_id, action_id) tracker_id, tracker_name, event_type, action_data, sequence_id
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

revoke all on function public.completed_match_report(uuid) from public;
grant execute on function public.completed_match_report(uuid) to authenticated;
