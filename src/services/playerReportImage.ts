import { getScore, type GameState, type Player, type Team } from '../domain/game'
import { calculatePlayerBoxScore, shotPercentage } from '../domain/statistics'

export const playerReportImageWidth = 1080
export const playerReportImageHeight = 1920

type PlayerReportImageInput = {
  game: GameState
  player: Player
  playerName: string
  matchTitle: string
  matchDate: string
  madeLabel: string
  missedLabel: string
  locationLabel: string
  backcourtLabel: string
  missingLocationLabel: string
}

function escapeXml(value: string) {
  return value.replace(/[<>&'"]/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;',
  })[character]!)
}

function teamColor(team: Team | undefined) {
  return /^#[\da-f]{6}$/i.test(team?.color ?? '') ? team!.color : '#28584f'
}

export function buildPlayerReportSvg(input: PlayerReportImageInput) {
  const { game, player } = input
  const stats = calculatePlayerBoxScore(game.actions, player.id)
  const score = getScore(game)
  const playerTeam = game.teams.find((team) => team.id === player.teamId)
  const shots = game.actions.filter((action) =>
    action.playerId === player.id
    && (action.type === 'score' || action.type === 'missed_shot')
    && action.value > 1,
  )
  const markers = shots.flatMap((shot) => {
    if (shot.shotLocation?.area !== 'opponent') return []
    const x = 15 + shot.shotLocation.x * 270 / 100
    const y = 10 + shot.shotLocation.y * 200 / 100
    return shot.type === 'score'
      ? [`<circle data-shot="made" cx="${x}" cy="${y}" r="7" fill="#2f8e63" stroke="#fff" stroke-width="2.5"/>`]
      : [`<g data-shot="missed" transform="translate(${x} ${y})" fill="none" stroke="#bf4e48" stroke-width="4" stroke-linecap="round"><path d="M-6-6 6 6M6-6-6 6"/></g>`]
  }).join('')
  const backcourtCount = shots.filter((shot) => shot.shotLocation?.area === 'own').length
  const missingCount = shots.filter((shot) => !shot.shotLocation).length
  const statCards = [
    ['PTS', String(stats.points)],
    ['REB', String(stats.rebounds)],
    ['AST', String(stats.assists)],
    ['FG', `${stats.fieldGoals.made}/${stats.fieldGoals.attempted}`],
    ['3P', `${stats.threePointers.made}/${stats.threePointers.attempted}`],
    ['FT', `${stats.freeThrows.made}/${stats.freeThrows.attempted}`],
    ['STL', String(stats.steals)],
    ['BLK', String(stats.blocks)],
    ['TO', String(stats.turnovers)],
    ['PF', String(stats.fouls)],
  ].map(([label, value], index) => {
    const x = 72 + (index % 5) * 192
    const y = 365 + Math.floor(index / 5) * 145
    return `<g><rect x="${x}" y="${y}" width="168" height="120" rx="18" fill="#fff" stroke="#e6e2da"/>
      <text x="${x + 84}" y="${y + 66}" text-anchor="middle" font-family="Arial,sans-serif" font-size="36" font-weight="800" fill="#192925">${escapeXml(value)}</text>
      <text x="${x + 84}" y="${y + 101}" text-anchor="middle" font-family="Arial,sans-serif" font-size="19" font-weight="700" fill="#71817b">${escapeXml(label)}</text></g>`
  }).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${playerReportImageWidth}" height="${playerReportImageHeight}" viewBox="0 0 ${playerReportImageWidth} ${playerReportImageHeight}">
    <rect width="1080" height="1920" fill="#f4f3ef"/>
    <rect width="1080" height="330" fill="${teamColor(playerTeam)}"/>
    <path d="M0 274C250 330 820 230 1080 300V330H0Z" fill="#f26a36"/>
    <text x="72" y="70" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="3" fill="#ffffffaa">${escapeXml(input.locationLabel.toUpperCase())}</text>
    <text x="72" y="122" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#ffffffd9">${escapeXml(input.matchTitle)}</text>
    <text x="72" y="166" font-family="Arial,sans-serif" font-size="22" fill="#ffffffaa">${escapeXml(input.matchDate)}</text>
    <circle cx="124" cy="248" r="43" fill="#ffffff18" stroke="#ffffff66" stroke-width="3"/>
    <text x="124" y="261" text-anchor="middle" font-family="Arial,sans-serif" font-size="36" font-weight="800" fill="#fff">${escapeXml(player.jerseyNumber || '—')}</text>
    <text x="190" y="247" font-family="Arial,sans-serif" font-size="44" font-weight="800" fill="#fff">${escapeXml(input.playerName)}</text>
    <text x="190" y="282" font-family="Arial,sans-serif" font-size="23" fill="#ffffffbb">${escapeXml(playerTeam?.name ?? '')}</text>
    <text x="1008" y="242" text-anchor="end" font-family="Arial,sans-serif" font-size="52" font-weight="800" fill="#fff">${score[0]?.points ?? 0} – ${score[1]?.points ?? 0}</text>
    ${statCards}
    <text x="72" y="690" font-family="Arial,sans-serif" font-size="26" font-weight="800" fill="#192925">${escapeXml(input.locationLabel)}</text>
    <rect x="72" y="720" width="936" height="760" rx="20" fill="#c5aa86"/>
    <svg x="84" y="750" width="912" height="700" viewBox="0 0 300 232" aria-hidden="true">
      <rect x="3" y="3" width="294" height="226" rx="4" fill="#c5aa86"/>
      <rect x="15" y="10" width="270" height="200" fill="none" stroke="#fff3df" stroke-width="2"/>
      <path d="M35 10V76C35 139 86 166 150 166S265 139 265 76V10" fill="none" stroke="#fff3df" stroke-width="1.5"/>
      <rect x="104" y="10" width="92" height="85" fill="none" stroke="#fff3df" stroke-width="1.5"/>
      <circle cx="150" cy="95" r="30" fill="none" stroke="#fff3df" stroke-width="1.5"/>
      <circle cx="150" cy="29" r="7" fill="none" stroke="#fff3df" stroke-width="1.5"/>
      <path d="M132 17H168" fill="none" stroke="#fff3df" stroke-width="3" stroke-linecap="round"/>
      <path d="M15 210H285" fill="none" stroke="#fff3df" stroke-width="1.5"/>
      ${markers}
    </svg>
    <circle cx="88" cy="1532" r="8" fill="#2f8e63"/><text x="108" y="1540" font-family="Arial,sans-serif" font-size="20" fill="#596862">${escapeXml(input.madeLabel)}</text>
    <path d="M205 1524l16 16m0-16-16 16" stroke="#bf4e48" stroke-width="5" stroke-linecap="round"/>
    <text x="236" y="1540" font-family="Arial,sans-serif" font-size="20" fill="#596862">${escapeXml(input.missedLabel)}</text>
    <text x="1008" y="1540" text-anchor="end" font-family="Arial,sans-serif" font-size="19" fill="#596862">${escapeXml(input.backcourtLabel.replace('{count}', String(backcourtCount)))}</text>
    ${missingCount ? `<text x="72" y="1590" font-family="Arial,sans-serif" font-size="18" fill="#7c8782">${escapeXml(input.missingLocationLabel.replace('{count}', String(missingCount)))}</text>` : ''}
    <path d="M72 1780H1008" stroke="#d9d6cf" stroke-width="2"/>
    <text x="72" y="1860" font-family="Arial,sans-serif" font-size="30" font-weight="800" fill="#f26a36">watchtower.</text>
    <text x="1008" y="1860" text-anchor="end" font-family="Arial,sans-serif" font-size="20" fill="#71817b">FG ${shotPercentage(stats.fieldGoals)}%</text>
  </svg>`
}

export async function createPlayerReportPng(input: PlayerReportImageInput): Promise<Blob> {
  const svg = buildPlayerReportSvg(input)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const next = new Image()
      next.onload = () => resolve(next)
      next.onerror = () => reject(new Error('The player report image could not be rendered.'))
      next.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = playerReportImageWidth
    canvas.height = playerReportImageHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is not available.')
    context.drawImage(image, 0, 0, playerReportImageWidth, playerReportImageHeight)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The PNG could not be created.')), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
