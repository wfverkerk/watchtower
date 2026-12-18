import { describe, expect, it } from 'vitest'
import { buildPlayerReportSvg } from './playerReportImage'

describe('player report image', () => {
  it('builds a portrait image with every located shot', () => {
    const svg = buildPlayerReportSvg({
      game: {
        teams: [{ id: 'home', name: 'Team A', color: '#28584f' }, { id: 'away', name: 'Team B', color: '#000000' }],
        players: [],
        actions: [
          { id: 'made', teamId: 'home', playerId: 'p1', type: 'score', value: 2, createdAt: 1, shotLocation: { area: 'opponent', x: 20, y: 30 } },
          { id: 'missed', teamId: 'home', playerId: 'p1', type: 'missed_shot', value: 3, createdAt: 2, shotLocation: { area: 'opponent', x: 70, y: 50 } },
        ],
        gameStarted: true,
      },
      player: { id: 'p1', teamId: 'home', name: 'Sari', jerseyNumber: '7', isOnCourt: false },
      playerName: 'Sari',
      matchTitle: 'Team A – Team B',
      matchDate: '10 november 2026',
      madeLabel: 'Raak',
      missedLabel: 'Mis',
      locationLabel: 'Schotlocaties',
      backcourtLabel: '{count} vanaf eigen helft',
      missingLocationLabel: '{count} veldpoging(en) zonder opgeslagen locatie.',
    })

    expect(svg).toContain('width="1080" height="1920"')
    expect(svg.match(/data-shot="made"/g)).toHaveLength(1)
    expect(svg.match(/data-shot="missed"/g)).toHaveLength(1)
  })
})
