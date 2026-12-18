create table public.product_usage_events (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null,
  session_id uuid not null,
  event_name text not null,
  screen text,
  action text,
  flow text,
  step text,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  constraint product_usage_events_name_check check (
    event_name in ('screen_view', 'button_click', 'feature_used', 'flow_step', 'flow_completed', 'flow_dropped')
  ),
  constraint product_usage_events_time_check check (occurred_at <= now() + interval '5 minutes')
);

alter table public.product_usage_events enable row level security;

create index product_usage_events_time_idx on public.product_usage_events (occurred_at desc);
create index product_usage_events_name_idx on public.product_usage_events (event_name, occurred_at desc);
create index product_usage_events_flow_idx on public.product_usage_events (flow, step, occurred_at desc);

create or replace function public.record_product_usage_events(p_events jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 100 then
    raise exception 'Invalid usage event batch';
  end if;

  delete from public.product_usage_events where occurred_at < now() - interval '180 days';

  for v_event in select value from jsonb_array_elements(p_events)
  loop
    if jsonb_typeof(v_event) <> 'object'
      or jsonb_typeof(v_event->'installationId') is distinct from 'string'
      or jsonb_typeof(v_event->'sessionId') is distinct from 'string'
      or jsonb_typeof(v_event->'eventName') is distinct from 'string'
      or v_event->>'eventName' not in ('screen_view', 'button_click', 'feature_used', 'flow_step', 'flow_completed', 'flow_dropped')
      or (v_event->>'screen' is not null and length(v_event->>'screen') > 80)
      or (v_event->>'action' is not null and length(v_event->>'action') > 80)
      or (v_event->>'flow' is not null and length(v_event->>'flow') > 80)
      or (v_event->>'step' is not null and length(v_event->>'step') > 80) then
      raise exception 'Invalid usage event';
    end if;

    insert into public.product_usage_events (
      installation_id, session_id, event_name, screen, action, flow, step, occurred_at
    ) values (
      (v_event->>'installationId')::uuid,
      (v_event->>'sessionId')::uuid,
      v_event->>'eventName',
      nullif(v_event->>'screen', ''),
      nullif(v_event->>'action', ''),
      nullif(v_event->>'flow', ''),
      nullif(v_event->>'step', ''),
      coalesce((v_event->>'occurredAt')::timestamptz, now())
    );
  end loop;
end;
$$;

create or replace function public.product_usage_dashboard(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 90)));
begin
  if auth.uid() is null then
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

revoke all on table public.product_usage_events from public, anon, authenticated;
revoke all on function public.record_product_usage_events(jsonb) from public;
revoke all on function public.product_usage_dashboard(integer) from public;
grant execute on function public.record_product_usage_events(jsonb) to authenticated;
grant execute on function public.product_usage_dashboard(integer) to authenticated;
