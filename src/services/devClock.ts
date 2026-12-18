function timeTravelDays() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return 0
  const value = new URL(window.location.href).searchParams.get('timeTravel')?.trim()
  if (value === 'tomorrow') return 1
  if (value === 'yesterday') return -1
  if (!value || !/^-?\d+$/.test(value)) return 0
  const days = Number(value)
  return Number.isSafeInteger(days) ? days : 0
}

export function activeTimeTravelDays() {
  return timeTravelDays()
}

export function devNow() {
  const now = new Date(Date.now())
  const days = activeTimeTravelDays()
  if (days) now.setDate(now.getDate() + days)
  return now.getTime()
}
