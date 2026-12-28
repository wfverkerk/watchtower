import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('FOYS club catalog migration', () => {
  it('adds missing scheduled clubs with their official logo URL', async () => {
    const db = new PGlite()
    await db.exec(`
      create table public.opponent_teams (
        id uuid default gen_random_uuid() primary key,
        name text not null,
        logo_file text
      );
      create unique index opponent_teams_name_key on public.opponent_teams (lower(btrim(name)));
      create table public.zoebas_schedule (
        home_club text,
        away_club text,
        home_logo_url text,
        away_logo_url text
      );
      insert into public.zoebas_schedule
        (home_club, away_club, home_logo_url, away_logo_url)
      values
        ('SC Amforça', 'Zoebas', 'https://images.example/amforca.png', 'https://images.example/zoebas.png');
    `)
    const migration = await readFile('supabase/migrations/20261228172000_sync_opponent_clubs_from_foys.sql', 'utf8')
    await db.exec(migration)
    await db.exec(migration)

    const clubs = (
      await db.query<{ name: string; source_logo_url: string | null }>(
        'select name, source_logo_url from public.opponent_teams order by name',
      )
    ).rows

    expect(clubs).toEqual([{ name: 'SC Amforça', source_logo_url: 'https://images.example/amforca.png' }])
    await db.close()
  })
})
