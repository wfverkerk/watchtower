import { callRpc as rpc } from './supabaseRpc'
import { isRecord } from '../domain/guards'

export type UsageMetric = { key: string; count: number }
export type UsageFunnel = {
  flow: string
  steps: { step: string; count: number; drops: number }[]
}
export type UsageDashboard = {
  days: number
  eventCount: number
  installationCount: number
  sessionCount: number
  topEvents: UsageMetric[]
  topScreens: UsageMetric[]
  topActions: UsageMetric[]
  funnels: UsageFunnel[]
}

function metrics(value: unknown): UsageMetric[] {
  if (
    !Array.isArray(value) ||
    !value.every((item) => isRecord(item) && typeof item.key === 'string' && typeof item.count === 'number')
  ) {
    throw new Error('Invalid usage dashboard metrics.')
  }
  return value.map((item) => ({ key: String(item.key), count: Number(item.count) }))
}

export async function loadUsageDashboard(days = 30): Promise<UsageDashboard> {
  const value = await rpc('product_usage_dashboard', { p_days: days })
  return parseUsageDashboard(value)
}

export function parseUsageDashboard(value: unknown): UsageDashboard {
  if (
    !isRecord(value) ||
    typeof value.days !== 'number' ||
    typeof value.eventCount !== 'number' ||
    typeof value.installationCount !== 'number' ||
    typeof value.sessionCount !== 'number' ||
    !Array.isArray(value.funnels) ||
    !value.funnels.every(
      (flow) =>
        isRecord(flow) &&
        typeof flow.flow === 'string' &&
        Array.isArray(flow.steps) &&
        flow.steps.every(
          (step) =>
            isRecord(step) &&
            typeof step.step === 'string' &&
            typeof step.count === 'number' &&
            typeof step.drops === 'number',
        ),
    )
  ) {
    throw new Error('Invalid usage dashboard.')
  }
  return {
    days: value.days,
    eventCount: value.eventCount,
    installationCount: value.installationCount,
    sessionCount: value.sessionCount,
    topEvents: metrics(value.topEvents),
    topScreens: metrics(value.topScreens),
    topActions: metrics(value.topActions),
    funnels: value.funnels.map((flow) => ({
      flow: String(flow.flow),
      steps: (flow.steps as Record<string, unknown>[]).map((step) => ({
        step: String(step.step),
        count: Number(step.count),
        drops: Number(step.drops),
      })),
    })),
  }
}
