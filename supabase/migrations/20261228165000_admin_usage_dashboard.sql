create or replace function public.product_usage_dashboard(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)));
  v_role text := coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb)->>'role', '');
begin
  if auth.uid() is null and v_role <> 'service_role' then
    raise exception 'Authentication required';
  end if;

  return jsonb_build_object(
    'days', greatest(1, least(coalesce(p_days, 30), 90)),
    'eventCount', (select count(*) from public.product_usage_events where occurred_at >= v_since),
    'installationCount', (select count(distinct installation_id) from public.product_usage_events where occurred_at >= v_since),
    'sessionCount', (select count(distinct session_id) from public.product_usage_events where occurred_at >= v_since),
    'topEvents', coalesce((
      select jsonb_agg(jsonb_build_object('key', event_name, 'count', count) order by count desc)
      from (
        select event_name, count(*) count
        from public.product_usage_events
        where occurred_at >= v_since
        group by event_name
        order by count(*) desc
        limit 12
      ) items
    ), '[]'::jsonb),
    'topScreens', coalesce((
      select jsonb_agg(jsonb_build_object('key', screen, 'count', count) order by count desc)
      from (
        select screen, count(*) count
        from public.product_usage_events
        where occurred_at >= v_since and screen is not null
        group by screen
        order by count(*) desc
        limit 12
      ) items
    ), '[]'::jsonb),
    'topActions', coalesce((
      select jsonb_agg(jsonb_build_object('key', action, 'count', count) order by count desc)
      from (
        select action, count(*) count
        from public.product_usage_events
        where occurred_at >= v_since and action is not null
        group by action
        order by count(*) desc
        limit 15
      ) items
    ), '[]'::jsonb),
    'funnels', coalesce((
      select jsonb_agg(jsonb_build_object(
        'flow', flow,
        'steps', steps
      ) order by flow)
      from (
        select flow, jsonb_agg(jsonb_build_object(
          'step', step,
          'count', count,
          'drops', drops
        ) order by min_sequence) steps
        from (
          select flow, step, count(distinct session_id) count,
            count(distinct session_id) filter (where event_name = 'flow_dropped') drops,
            min(occurred_at) min_sequence
          from public.product_usage_events
          where occurred_at >= v_since and flow is not null and step is not null
            and event_name in ('flow_step', 'flow_completed', 'flow_dropped')
          group by flow, step
        ) steps
        group by flow
      ) flows
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.product_usage_dashboard(integer) from public;
grant execute on function public.product_usage_dashboard(integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.product_usage_dashboard(integer) to service_role;
  end if;
end;
$$;
