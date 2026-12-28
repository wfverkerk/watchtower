import { describe, expect, it } from 'vitest'
import { toRow } from './foys'

describe('FOYS club sync data', () => {
  it('keeps organization ids and logo URLs alongside match data', () => {
    const row = toRow(
      'program',
      {
        id: 42,
        date: '2027-01-24',
        startTime: '12:00:00',
        homeTeamName: 'SC Amforça X',
        awayTeamName: 'Zoebas X',
        competition: { id: 12 },
        homeOrganisation: { id: '34cc39ca-94c4-434a-81de-46a942ac0939', name: 'SC Amforça' },
        awayOrganisation: { id: 'f7729ca8-4e22-4ae3-bede-6e36c2f507eb', name: 'Zoebas' },
        homeLogoUrl: 'https://images.example/amforca.png',
        awayLogoUrl: 'https://images.example/zoebas.png',
      },
      '2026-12-28T00:00:00.000Z',
    )

    expect(row).toMatchObject({
      home_club: 'SC Amforça',
      away_club: 'Zoebas',
      home_club_id: '34cc39ca-94c4-434a-81de-46a942ac0939',
      away_club_id: 'f7729ca8-4e22-4ae3-bede-6e36c2f507eb',
      home_logo_url: 'https://images.example/amforca.png',
      away_logo_url: 'https://images.example/zoebas.png',
    })
  })
})
