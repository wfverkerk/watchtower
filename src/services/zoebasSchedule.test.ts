import { describe, expect, it } from 'vitest'
import { mergeLiveFoysGames } from './zoebasSchedule'
import type { ScheduleGame } from '../domain/schedule'

const schedule: ScheduleGame[] = [
  {
    id: '42',
    kind: 'program',
    date: '2026-12-06',
    startTime: '14:00',
    homeTeam: 'X12-1',
    awayTeam: 'X12-2',
    homeScore: null,
    awayScore: null,
    status: 'Planned',
    venue: 'Noordhove',
    homePosition: 2,
    awayPosition: 4,
    hasStats: true,
  },
]

describe('live FOYS schedule merge', () => {
  it('updates today’s score and status while preserving cached metadata', () => {
    expect(
      mergeLiveFoysGames(
        schedule,
        {
          items: [
            {
              id: 42,
              date: '2026-12-06T00:00:00Z',
              startTime: '14:00:00',
              homeTeamName: 'X12-1',
              awayTeamName: 'X12-2',
              status: 'Live',
              homeScore: 28,
              awayScore: 24,
              address: { latitude: 52.1, longitude: 4.3 },
            },
          ],
        },
        '2026-12-06',
      )[0],
    ).toMatchObject({
      ...schedule[0],
      kind: 'result',
      homeScore: 28,
      awayScore: 24,
      status: 'Live',
      latitude: 52.1,
      longitude: 4.3,
    })
  })

  it('adds today’s official game and ignores games from another date', () => {
    const merged = mergeLiveFoysGames(
      [],
      {
        items: [
          {
            id: 43,
            date: '2026-12-06',
            startTime: '16:00:00',
            homeTeamName: 'M18-1',
            awayTeamName: 'M18-2',
            status: 'Planned',
            accommodationName: 'De Crosser',
            address: { latitude: 52.2, longitude: 4.4 },
          },
          {
            id: 44,
            date: '2026-12-07',
            startTime: '16:00:00',
            homeTeamName: 'MSE-1',
            awayTeamName: 'MSE-2',
            status: 'Planned',
          },
        ],
      },
      '2026-12-06',
    )
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({
      id: '43',
      kind: 'program',
      date: '2026-12-06',
      venue: 'De Crosser',
      latitude: 52.2,
      longitude: 4.4,
    })
  })

  it('keeps the database id when FOYS changes the id but the game metadata matches', () => {
    const merged = mergeLiveFoysGames(
      schedule,
      {
        items: [
          {
            id: 999,
            date: '2026-12-06',
            startTime: '14:00:00',
            homeTeamName: 'X12-1',
            awayTeamName: 'X12-2',
            status: 'Live',
            homeScore: 10,
            awayScore: 8,
          },
        ],
      },
      '2026-12-06',
    )

    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({ id: '42', kind: 'result', homeScore: 10, awayScore: 8 })
  })
})
