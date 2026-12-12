create table public.video_replay_access (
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

revoke all on table public.video_replay_access from public, anon, authenticated;
revoke all on function public.unlock_video_replay(text) from public;
grant execute on function public.unlock_video_replay(text) to authenticated;
revoke all on function public.open_video_replay_session(uuid, jsonb, text) from public;
grant execute on function public.open_video_replay_session(uuid, jsonb, text) to authenticated;

revoke execute on function public.admin_dashboard() from authenticated;
revoke execute on function public.is_platform_admin() from authenticated;
revoke execute on function public.set_team_coach(text, text, text[]) from authenticated;
revoke execute on function public.remove_team_coach(text, uuid) from authenticated;
revoke execute on function public.set_session_final(uuid) from authenticated;
revoke execute on function public.statistics_save_player(text, uuid, text, text, boolean) from authenticated;
