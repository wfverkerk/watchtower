import {
  effectiveFieldGoalPercentage,
  shootingBenchmarkLevel,
  trueShootingPercentage,
  type PlayerBoxScore,
  type ShootingBenchmark,
  type ShootingBenchmarkLevel,
} from '../domain/statistics'

export type TeamStatisticsImageRow = {
  name: string
  jerseyNumber: string
  stats: PlayerBoxScore
  plusMinus: number | null
}

type TeamStatisticsImageColumn = {
  label: string
  value: (stats: PlayerBoxScore) => number | string
  benchmark?: ShootingBenchmark
}

export type TeamStatisticsImageInput = {
  title: string
  subtitle: string
  playerLabel: string
  rows: TeamStatisticsImageRow[]
  dateLabel: string
}

const width = 1920
const margin = 64
const playerWidth = 300
const plusMinusWidth = 110
const shootingBenchmarkColors: Record<ShootingBenchmarkLevel, string> = {
  danger: '#ff7488',
  warning: '#d99567',
  success: '#86d7a5',
  gold: '#f6ca83',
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

function percentage(made: number, attempted: number) {
  return attempted ? ((made * 100) / attempted).toFixed(1) : '0.0'
}

const columns: TeamStatisticsImageColumn[] = [
  { label: 'FGM', value: (stats) => stats.fieldGoals.made },
  { label: 'FGA', value: (stats) => stats.fieldGoals.attempted },
  { label: 'FG%', value: (stats) => percentage(stats.fieldGoals.made, stats.fieldGoals.attempted) },
  {
    label: '2P%',
    value: (stats) => percentage(stats.twoPointers.made, stats.twoPointers.attempted),
    benchmark: 'twoPoint',
  },
  { label: '3PM', value: (stats) => stats.threePointers.made },
  { label: '3PA', value: (stats) => stats.threePointers.attempted },
  {
    label: '3P%',
    value: (stats) => percentage(stats.threePointers.made, stats.threePointers.attempted),
    benchmark: 'threePoint',
  },
  { label: 'eFG%', value: (stats) => effectiveFieldGoalPercentage(stats).toFixed(1) },
  { label: 'FTM', value: (stats) => stats.freeThrows.made },
  { label: 'FTA', value: (stats) => stats.freeThrows.attempted },
  {
    label: 'FT%',
    value: (stats) => percentage(stats.freeThrows.made, stats.freeThrows.attempted),
    benchmark: 'freeThrow',
  },
  { label: 'TS%', value: (stats) => trueShootingPercentage(stats).toFixed(1) },
  { label: 'OREB', value: (stats) => stats.offensiveRebounds },
  { label: 'DREB', value: (stats) => stats.defensiveRebounds },
  { label: 'REB', value: (stats) => stats.rebounds },
  { label: 'AST', value: (stats) => stats.assists },
  { label: 'STL', value: (stats) => stats.steals },
  { label: 'BLK', value: (stats) => stats.blocks },
  { label: 'TO', value: (stats) => stats.turnovers },
  { label: 'PF', value: (stats) => stats.fouls },
  { label: 'PTS', value: (stats) => stats.points },
]

export function buildTeamStatisticsSvg(input: TeamStatisticsImageInput) {
  const tableWidth = width - margin * 2
  const statWidth = (tableWidth - playerWidth - plusMinusWidth) / columns.length
  const headerHeight = 84
  const rowHeight = 82
  const tableTop = 220
  const height = tableTop + headerHeight + input.rows.length * rowHeight + 96
  const statCells = (stats: PlayerBoxScore, offsetX: number, y: number) =>
    columns
      .map((column, index) => {
        const value = column.value(stats)
        const fill = column.benchmark
          ? shootingBenchmarkColors[shootingBenchmarkLevel(Number(value), column.benchmark)]
          : '#fff'
        return `<text x="${offsetX + statWidth * index + statWidth / 2}" y="${y}" text-anchor="middle" fill="${fill}" font-family="Arial,sans-serif" font-size="24" font-weight="700">${escapeXml(String(value))}</text>`
      })
      .join('')
  const rows = input.rows
    .map((row, index) => {
      const y = tableTop + headerHeight + index * rowHeight
      const textY = y + 52
      const plusMinus = row.plusMinus === null ? '—' : row.plusMinus > 0 ? `+${row.plusMinus}` : row.plusMinus
      return `<g data-player="${escapeXml(row.jerseyNumber)}">
        <rect x="${margin}" y="${y}" width="${tableWidth}" height="${rowHeight}" fill="${index % 2 ? '#34272f' : '#2a1f2d'}"/>
        <rect x="${margin + 18}" y="${y + 17}" width="48" height="48" rx="12" fill="#f6ca83"/>
        <text x="${margin + 42}" y="${textY}" text-anchor="middle" fill="#2a1f2d" font-family="Arial,sans-serif" font-size="23" font-weight="800">${escapeXml(row.jerseyNumber || '—')}</text>
        <text x="${margin + 82}" y="${textY}" fill="#fff" font-family="Arial,sans-serif" font-size="25" font-weight="700">${escapeXml(row.name)}</text>
        ${statCells(row.stats, margin + playerWidth, textY)}
        <text x="${width - margin - plusMinusWidth / 2}" y="${textY}" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-size="24" font-weight="700">${escapeXml(String(plusMinus))}</text>
      </g>`
    })
    .join('')
  const headers = columns
    .map(
      (column, index) =>
        `<text x="${margin + playerWidth + statWidth * index + statWidth / 2}" y="${tableTop + 53}" text-anchor="middle" fill="#ddd5e1" font-family="Arial,sans-serif" font-size="22" font-weight="700">${escapeXml(column.label)}</text>`,
    )
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="#18101a"/>
    <text x="${margin}" y="78" fill="#fff" font-family="Arial,sans-serif" font-size="44" font-weight="800">${escapeXml(input.title)}</text>
    <text x="${margin}" y="128" fill="#a89fae" font-family="Arial,sans-serif" font-size="24">${escapeXml(input.subtitle)}</text>
    <text x="${width - margin}" y="128" text-anchor="end" fill="#a89fae" font-family="Arial,sans-serif" font-size="24">${escapeXml(input.dateLabel)}</text>
    <rect x="${margin}" y="${tableTop}" width="${tableWidth}" height="${headerHeight}" fill="#46343f"/>
    <text x="${margin + 20}" y="${tableTop + 53}" fill="#ddd5e1" font-family="Arial,sans-serif" font-size="22" font-weight="700">${escapeXml(input.playerLabel.toLocaleUpperCase())}</text>
    ${headers}
    <text x="${width - margin - plusMinusWidth / 2}" y="${tableTop + 53}" text-anchor="middle" fill="#ddd5e1" font-family="Arial,sans-serif" font-size="22" font-weight="700">+/-</text>
    ${rows}
    <text x="${margin}" y="${height - 36}" fill="#f27b4f" font-family="Arial,sans-serif" font-size="28" font-weight="800">watchtower.</text>
  </svg>`
}

export async function createTeamStatisticsPng(input: TeamStatisticsImageInput): Promise<Blob> {
  const svg = buildTeamStatisticsSvg(input)
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const next = new Image()
      next.onload = () => resolve(next)
      next.onerror = () => reject(new Error('The team statistics image could not be rendered.'))
      next.src = url
    })
    const viewBox = svg.match(/viewBox="0 0 (\d+) (\d+)"/)!
    const canvas = document.createElement('canvas')
    canvas.width = Number(viewBox[1])
    canvas.height = Number(viewBox[2])
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is not available.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The PNG could not be created.'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
