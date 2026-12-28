alter table public.opponent_teams
  add column if not exists source_organisation_id uuid,
  add column if not exists source_logo_url text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.opponent_teams'::regclass
      and conname = 'opponent_teams_source_logo_url_check'
  ) then
    alter table public.opponent_teams
      add constraint opponent_teams_source_logo_url_check
      check (source_logo_url is null or (source_logo_url like 'https://%' and length(source_logo_url) <= 500));
  end if;
end;
$$;

create unique index if not exists opponent_teams_source_organisation_id_key
  on public.opponent_teams (source_organisation_id)
  where source_organisation_id is not null;

alter table public.zoebas_schedule
  add column if not exists home_club_id uuid,
  add column if not exists away_club_id uuid;

with foys_clubs(name, source_logo_url) as (
  select home_club, home_logo_url
  from public.zoebas_schedule
  where home_club is not null
  union all
  select away_club, away_logo_url
  from public.zoebas_schedule
  where away_club is not null
),
catalogued as (
  select
    name,
    max(source_logo_url) filter (where source_logo_url is not null) as source_logo_url
  from foys_clubs
  where lower(btrim(translate(
    name,
    'áàäâãåçéèëêíìïîóòöôõúùüûñÁÀÄÂÃÅÇÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ',
    'aaaaaaceeeeiiiiooooouuuunAAAAAACEEEEIIIIOOOOOUUUUN'
  ))) <> 'zoebas'
  group by name
)
insert into public.opponent_teams (name, source_logo_url)
select c.name, c.source_logo_url
from catalogued c
where not exists (
  select 1
  from public.opponent_teams existing
  where lower(btrim(translate(
    existing.name,
    'áàäâãåçéèëêíìïîóòöôõúùüûñÁÀÄÂÃÅÇÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ',
    'aaaaaaceeeeiiiiooooouuuunAAAAAACEEEEIIIIOOOOOUUUUN'
  ))) = lower(btrim(translate(
    c.name,
    'áàäâãåçéèëêíìïîóòöôõúùüûñÁÀÄÂÃÅÇÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ',
    'aaaaaaceeeeiiiiooooouuuunAAAAAACEEEEIIIIOOOOOUUUUN'
  )))
);
