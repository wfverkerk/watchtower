import { reportWarning } from './logger'
import { getScore, type GameState, type Player, type Team } from '../domain/game'
import {
  calculatePlayerBoxScore,
  effectiveFieldGoalPercentage,
  matchBestBoxScoreKeys,
  shotPercentage,
  trueShootingPercentage,
  type PlayerBoxScoreKey,
} from '../domain/statistics'

export const playerReportImageWidth = 1080
export const playerReportImageHeight = 1920

export type PlayerReportImageInput = {
  game: GameState
  player: Player
  playerName: string
  matchTitle: string
  matchDate: string
  matchLocation: string
  finalLabel: string
  matchBestLabel: string
  homeLogoUrl?: string | null
  awayLogoUrl?: string | null
  homeLogoDataUrl?: string
  awayLogoDataUrl?: string
  statLabels: {
    points: string
    rebounds: string
    assists: string
    steals: string
    fieldGoals: string
    threePointers: string
    freeThrows: string
    effectiveFieldGoal: string
    trueShooting: string
    turnovers: string
    fouls: string
    blocks: string
    offensiveRebounds: string
    defensiveRebounds: string
  }
  madeLabel: string
  missedLabel: string
  locationLabel: string
  backcourtLabel: string
  missingLocationLabel: string
}

function escapeXml(value: string) {
  return value.replace(
    /[<>&'"]/g,
    (character) =>
      ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        "'": '&apos;',
        '"': '&quot;',
      })[character]!,
  )
}

function teamColor(team: Team | undefined) {
  return /^#[\da-f]{6}$/i.test(team?.color ?? '') ? team!.color : '#28584f'
}

function teamLogo(x: number, team: Team | undefined, dataUrl?: string) {
  const center = x + 70
  const initials =
    (team?.name ?? '—')
      .match(/[A-Za-zÀ-ÿ0-9]+/gu)
      ?.slice(0, 2)
      .map((part) => part[0])
      .join('') ?? '—'
  if (dataUrl) {
    return `<circle cx="${center}" cy="70" r="62" fill="#fff"/>
      <image href="${escapeXml(dataUrl)}" x="${x + 12}" y="12" width="116" height="116" preserveAspectRatio="xMidYMid meet"/>`
  }
  return `<circle cx="${center}" cy="70" r="62" fill="#ffffff12" stroke="#ffffff55" stroke-width="3"/>
    <text x="${center}" y="82" text-anchor="middle" font-family="Arial,sans-serif" font-size="34" font-weight="800" fill="#fff">${escapeXml(initials)}</text>`
}

async function logoDataUrl(url?: string | null) {
  if (!url) return undefined
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Logo request failed (${response.status}).`)
    const blob = await response.blob()
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('The team logo could not be read.'))
      reader.readAsDataURL(blob)
    })
  } catch (reason) {
    reportWarning('Falling back to team initials in the player report.', reason)
    return undefined
  }
}

export function buildPlayerReportSvg(input: PlayerReportImageInput) {
  const { game, player } = input
  const stats = calculatePlayerBoxScore(game.actions, player.id)
  const score = getScore(game)
  const playerTeam = game.teams.find((team) => team.id === player.teamId)
  const shots = game.actions.filter(
    (action) =>
      action.playerId === player.id && (action.type === 'score' || action.type === 'missed_shot') && action.value > 1,
  )
  const markers = shots
    .flatMap((shot) => {
      if (shot.shotLocation?.area !== 'opponent') return []
      const x = 15 + (shot.shotLocation.x * 270) / 100
      const y = 10 + (shot.shotLocation.y * 200) / 100
      return shot.type === 'score'
        ? [`<circle data-shot="made" cx="${x}" cy="${y}" r="7" fill="#2f8e63" stroke="#fff" stroke-width="2.5"/>`]
        : [
            `<g data-shot="missed" transform="translate(${x} ${y})" fill="none" stroke="#bf4e48" stroke-width="4" stroke-linecap="round"><path d="M-6-6 6 6M6-6-6 6"/></g>`,
          ]
    })
    .join('')
  const backcourtCount = shots.filter((shot) => shot.shotLocation?.area === 'own').length
  const missingCount = shots.filter((shot) => !shot.shotLocation).length
  const best = matchBestBoxScoreKeys(
    game.actions,
    player.id,
    game.players.filter((teamPlayer) => teamPlayer.teamId === player.teamId).map((teamPlayer) => teamPlayer.id),
  )
  const statRows: [string, string, string | undefined, PlayerBoxScoreKey | undefined][] = [
    [input.statLabels.points, String(stats.points), undefined, 'points'],
    [input.statLabels.rebounds, String(stats.rebounds), undefined, 'rebounds'],
    [input.statLabels.assists, String(stats.assists), undefined, 'assists'],
    [input.statLabels.turnovers, String(stats.turnovers), undefined, 'turnovers'],
    [
      input.statLabels.fieldGoals,
      `${stats.fieldGoals.made} - ${stats.fieldGoals.attempted}`,
      `${shotPercentage(stats.fieldGoals)}%`,
      'fieldGoals',
    ],
    [
      input.statLabels.threePointers,
      `${stats.threePointers.made} - ${stats.threePointers.attempted}`,
      `${shotPercentage(stats.threePointers)}%`,
      'threePointers',
    ],
    [
      input.statLabels.freeThrows,
      `${stats.freeThrows.made} - ${stats.freeThrows.attempted}`,
      `${shotPercentage(stats.freeThrows)}%`,
      'freeThrows',
    ],
    [input.statLabels.effectiveFieldGoal, `${effectiveFieldGoalPercentage(stats).toFixed(1)}%`, undefined, undefined],
    [input.statLabels.trueShooting, `${trueShootingPercentage(stats).toFixed(1)}%`, undefined, undefined],
    [input.statLabels.steals, String(stats.steals), undefined, 'steals'],
    [input.statLabels.fouls, String(stats.fouls), undefined, 'fouls'],
    [input.statLabels.blocks, String(stats.blocks), undefined, 'blocks'],
    [input.statLabels.offensiveRebounds, String(stats.offensiveRebounds), undefined, 'offensiveRebounds'],
    [input.statLabels.defensiveRebounds, String(stats.defensiveRebounds), undefined, 'defensiveRebounds'],
  ]
  const statCards = statRows
    .map(([label, value, percentage, key], index) => {
      const x = 72 + (index % 5) * 190
      const y = 350 + Math.floor(index / 5) * 164
      const isBest = key ? best.has(key) : false
      return `<g><rect x="${x}" y="${y}" width="166" height="140" rx="16" fill="#fff" stroke="${isBest ? '#f26a36' : '#eeece7'}" stroke-width="${isBest ? 3 : 1}"/>
      <text x="${x + 83}" y="${y + 31}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${label.length > 18 ? 13 : 16}" font-weight="700" fill="#898985">${escapeXml(label.toUpperCase())}</text>
      <text x="${x + 83}" y="${y + 88}" text-anchor="middle" font-family="Arial,sans-serif" font-size="38" font-weight="800" fill="#192925">${escapeXml(value)}</text>
      ${percentage ? `<text x="${x + 83}" y="${y + 112}" text-anchor="middle" font-family="Arial,sans-serif" font-size="19" fill="#898985">${escapeXml(percentage)}</text>` : ''}
      ${isBest ? `<rect x="${x + 13.5}" y="${y + 119}" width="139" height="18" rx="9" fill="#f26a36"/><text x="${x + 83}" y="${y + 132}" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="800" letter-spacing="1" fill="#fff">${escapeXml(input.matchBestLabel.toUpperCase())}</text>` : ''}
    </g>`
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${playerReportImageWidth}" height="${playerReportImageHeight}" viewBox="0 0 ${playerReportImageWidth} ${playerReportImageHeight}">
    <rect width="1080" height="1920" fill="#f7f6f3"/>
    <rect width="1080" height="330" fill="${teamColor(playerTeam)}"/>
    <path d="M0 274C250 330 820 230 1080 300V330H0Z" fill="#f26a36"/>
    <text x="72" y="70" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="3" fill="#ffffffaa">WATCHTOWER SPELERRAPPORT</text>
    <text x="72" y="122" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#ffffffd9">${escapeXml(input.matchTitle)}</text>
    <circle cx="124" cy="248" r="43" fill="#ffffff18" stroke="#ffffff66" stroke-width="3"/>
    <text x="124" y="261" text-anchor="middle" font-family="Arial,sans-serif" font-size="36" font-weight="800" fill="#fff">${escapeXml(player.jerseyNumber || '—')}</text>
    <text x="190" y="247" font-family="Arial,sans-serif" font-size="44" font-weight="800" fill="#fff">${escapeXml(input.playerName)}</text>
    <text x="190" y="282" font-family="Arial,sans-serif" font-size="23" fill="#ffffffbb">${escapeXml(playerTeam?.name ?? '')}</text>
    ${statCards}
    <text x="72" y="875" font-family="Arial,sans-serif" font-size="26" font-weight="800" fill="#192925">${escapeXml(input.locationLabel)}</text>
    <rect x="72" y="905" width="936" height="500" rx="20" fill="#c5aa86"/>
    <svg x="84" y="925" width="912" height="460" viewBox="0 0 300 232" aria-hidden="true">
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
    <circle cx="88" cy="1447" r="8" fill="#2f8e63"/><text x="108" y="1455" font-family="Arial,sans-serif" font-size="20" fill="#596862">${escapeXml(input.madeLabel)}</text>
    <path d="M205 1439l16 16m0-16-16 16" stroke="#bf4e48" stroke-width="5" stroke-linecap="round"/>
    <text x="236" y="1455" font-family="Arial,sans-serif" font-size="20" fill="#596862">${escapeXml(input.missedLabel)}</text>
    <text x="1008" y="1455" text-anchor="end" font-family="Arial,sans-serif" font-size="19" fill="#596862">${escapeXml(input.backcourtLabel.replace('{count}', String(backcourtCount)))}</text>
    ${missingCount ? `<text x="72" y="1490" font-family="Arial,sans-serif" font-size="18" fill="#7c8782">${escapeXml(input.missingLocationLabel.replace('{count}', String(missingCount)))}</text>` : ''}
    <g transform="translate(72 1525)">
      <rect width="936" height="235" rx="20" fill="#192925" stroke="#384843" stroke-width="2"/>
      ${teamLogo(24, game.teams[0], input.homeLogoDataUrl)}
      ${teamLogo(772, game.teams[1], input.awayLogoDataUrl)}
      <text x="175" y="62" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#ffffffb8">${escapeXml(game.teams[0]?.name ?? '')}</text>
      <text x="175" y="132" font-family="Arial,sans-serif" font-size="62" font-weight="800" fill="#fff">${score[0]?.points ?? 0}</text>
      <text x="468" y="66" text-anchor="middle" font-family="Arial,sans-serif" font-size="18" font-weight="700" letter-spacing="3" fill="#ffffff88">${escapeXml(input.finalLabel.toUpperCase())}</text>
      <text x="468" y="133" text-anchor="middle" font-family="Arial,sans-serif" font-size="64" font-weight="800" fill="#fff">–</text>
      <text x="761" y="62" text-anchor="end" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#ffffffb8">${escapeXml(game.teams[1]?.name ?? '')}</text>
      <text x="761" y="132" text-anchor="end" font-family="Arial,sans-serif" font-size="62" font-weight="800" fill="#fff">${score[1]?.points ?? 0}</text>
      <path d="M175 166H761" stroke="#ffffff22" stroke-width="2"/>
      <text x="468" y="203" text-anchor="middle" font-family="Arial,sans-serif" font-size="19" fill="#ffffffa8">${escapeXml(input.matchDate)} · ${escapeXml(input.matchLocation)}</text>
    </g>
    <text x="72" y="1865" font-family="Arial,sans-serif" font-size="30" font-weight="800" fill="#f26a36">watchtower.</text>
  </svg>`
}

export async function createPlayerReportPng(input: PlayerReportImageInput): Promise<Blob> {
  const [homeLogoDataUrl, awayLogoDataUrl] = await Promise.all([
    logoDataUrl(input.homeLogoUrl),
    logoDataUrl(input.awayLogoUrl),
  ])
  return renderPlayerReportPng({ ...input, homeLogoDataUrl, awayLogoDataUrl })
}

async function renderPlayerReportPng(input: PlayerReportImageInput): Promise<Blob> {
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
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The PNG could not be created.'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function createPlayerReportPngs(inputs: PlayerReportImageInput[]): Promise<Blob[]> {
  if (!inputs.length) return []
  const [homeLogoDataUrl, awayLogoDataUrl] = await Promise.all([
    logoDataUrl(inputs[0].homeLogoUrl),
    logoDataUrl(inputs[0].awayLogoUrl),
  ])
  const images: Blob[] = []
  for (const input of inputs) {
    images.push(await renderPlayerReportPng({ ...input, homeLogoDataUrl, awayLogoDataUrl }))
  }
  return images
}
