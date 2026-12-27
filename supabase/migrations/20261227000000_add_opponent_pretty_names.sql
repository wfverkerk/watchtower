alter table public.opponent_teams
  add column pretty_name text;

alter table public.opponent_teams
  add constraint opponent_teams_pretty_name_check
  check (pretty_name is null or (length(btrim(pretty_name)) >= 1 and length(btrim(pretty_name)) <= 60));

update public.opponent_teams
set pretty_name = 'Cangeroes'
where lower(btrim(name)) = 'bc utrecht cangeroes';
