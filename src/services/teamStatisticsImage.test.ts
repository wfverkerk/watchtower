import { describe, expect, it } from 'vitest'
import { buildTeamStatisticsSvg } from './teamStatisticsImage'

describe('team statistics image', () => {
  it('builds one landscape image containing every player and statistic column', () => {
    const svg = buildTeamStatisticsSvg({
      title: 'X12-1',
      subtitle: 'Teamoverzicht',
      playerLabel: 'Speler',
      dateLabel: '28 december 2026',
      rows: [
        {
          name: 'Sari',
          jerseyNumber: '7',
          stats: {
            points: 12,
            assists: 4,
            rebounds: 5,
            turnovers: 2,
            fouls: 3,
            blocks: 1,
            steals: 2,
            madeShots: 5,
            missedShots: 3,
            fieldGoals: { made: 5, attempted: 8 },
            twoPointers: { made: 3, attempted: 5 },
            threePointers: { made: 2, attempted: 3 },
            freeThrows: { made: 0, attempted: 1 },
            offensiveRebounds: 1,
            defensiveRebounds: 4,
          },
          plusMinus: 7,
        },
        {
          name: 'Milan',
          jerseyNumber: '4',
          stats: {
            points: 6,
            assists: 2,
            rebounds: 3,
            turnovers: 1,
            fouls: 2,
            blocks: 0,
            steals: 1,
            madeShots: 3,
            missedShots: 6,
            fieldGoals: { made: 3, attempted: 9 },
            twoPointers: { made: 2, attempted: 5 },
            threePointers: { made: 1, attempted: 4 },
            freeThrows: { made: 3, attempted: 3 },
            offensiveRebounds: 1,
            defensiveRebounds: 2,
          },
          plusMinus: -2,
        },
      ],
    })

    expect(svg).toContain('width="1920"')
    expect(svg).toContain('X12-1')
    expect(svg).toContain('Sari')
    expect(svg).toContain('FGM')
    expect(svg).toContain('eFG%')
    expect(svg).toContain('TS%')
    expect(svg).toContain('PTS')
    expect(svg).toContain('75.0')
    expect(svg).toContain('71.1')
    expect(svg).toContain('+7')
    expect(svg).toContain('watchtower.')
    expect(svg).toMatch(/fill="#ff7488"[^>]*>0\.0<\/text>/)
    expect(svg).toMatch(/fill="#d99567"[^>]*>25\.0<\/text>/)
    expect(svg).toMatch(/fill="#86d7a5"[^>]*>40\.0<\/text>/)
    expect(svg).toMatch(/fill="#f6ca83"[^>]*>60\.0<\/text>/)
  })
})
