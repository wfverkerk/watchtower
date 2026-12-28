import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('user defaults migration', () => {
  it('can run before the match location migration', async () => {
    const db = new PGlite()
    await db.exec('create role anon; create role authenticated;')
    await db.exec(await readFile('supabase/migrations/20261228163000_user_defaults.sql', 'utf8'))
    await db.exec('set role anon')

    const result = (await db.query<{ defaults: { expertMode: boolean } }>('select public.user_defaults() defaults'))
      .rows[0].defaults

    expect(result).toEqual({ expertMode: false })
    await db.close()
  })
})
