create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamp with time zone not null default now()
);

insert into public.app_settings (key, value)
values ('user_defaults', '{"expertMode": false}'::jsonb)
on conflict (key) do nothing;

create or replace function public.user_defaults() returns jsonb
language sql stable
set search_path to ''
as $$
  select coalesce(
    (select value from public.app_settings where key = 'user_defaults'),
    '{"expertMode": false}'::jsonb
  );
$$;

revoke all on function public.user_defaults() from public;
grant execute on function public.user_defaults() to anon, authenticated;
grant select on table public.app_settings to anon, authenticated;
