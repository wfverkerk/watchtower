import { reportWarning } from './logger'
import { callRpc } from './supabaseRpc'

export type UserDefaults = {
  expertMode: boolean
}

export async function loadUserDefaults(): Promise<UserDefaults> {
  let value: unknown
  try {
    value = await callRpc('user_defaults')
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason)
    if (
      !message.includes('user_defaults') ||
      (!message.includes('Could not find the function') && !message.includes('schema cache'))
    ) {
      throw reason
    }
    reportWarning('The user defaults migration is not installed; normal mode remains the default.', reason)
    return { expertMode: false }
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('expertMode' in value) ||
    typeof value.expertMode !== 'boolean'
  ) {
    throw new Error('The user defaults returned invalid data.')
  }
  return { expertMode: value.expertMode }
}
