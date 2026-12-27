import { describe, expect, it, vi } from 'vitest'
import { fetchRange, toRow } from '../supabase/functions/sync-zoebas-schedule/foys'

describe('FOYS schedule sync', () => {
  it('uses the competition from each returned match so second-half competitions are included', () => {
    expect(
      toRow(
        'program',
        {
          id: 539254,
          competition: { id: 5841, name: 'Gemengd U12 Regionaal 2e Helft Competitie - 3e divisie' },
          date: '2027-01-09T00:00:00Z',
          startTime: '11:00:00',
          homeTeamName: 'X12-1',
          awayTeamName: 'X12-1',
        },
        '2026-12-27T02:00:00Z',
      ),
    ).toMatchObject({ id: '539254', competition_id: 5841, home_team: 'X12-1' })
  })

  it('fetches the complete organisation schedule without a fixed competition filter', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      )

    await fetchRange('program', new Date('2026-12-27T01:00:00Z'), '2026-12-27T02:00:00Z')

    const url = new URL(String(fetchMock.mock.calls[0][0]))
    expect(url.searchParams.get('organisationId')).toBe('F7729CA8-4E22-4AE3-BEDE-6E36C2F507EB')
    expect(url.searchParams.get('startDate')).toBe('2026-12-27')
    expect(url.searchParams.has('competitionId')).toBe(false)
    fetchMock.mockRestore()
  })
})
