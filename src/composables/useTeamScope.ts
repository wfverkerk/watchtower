import { computed, ref } from 'vue'
import { reportError } from '../services/logger'

export type TeamScope = 'all' | 'mine' | `team:${string}`

const storageKey = 'watchtower-team-scope-v1'

function readScope(): TeamScope | null {
  try {
    const value = window.localStorage.getItem(storageKey)
    if (value === 'all' || value === 'mine' || value?.startsWith('team:')) return value as TeamScope
  } catch (reason) {
    reportError('Failed to read the selected team scope.', reason)
  }
  return null
}

const storedScope = readScope()
let hasSelectedScope = storedScope !== null
const scope = ref<TeamScope>(storedScope ?? 'all')

export function useTeamScope() {
  const selectedTeamName = computed(() => (scope.value.startsWith('team:') ? scope.value.slice(5) : null))

  function selectScope(value: TeamScope) {
    hasSelectedScope = true
    scope.value = value
    try {
      window.localStorage.setItem(storageKey, value)
    } catch (reason) {
      reportError('Failed to save the selected team scope.', reason)
    }
  }

  function initializeScope(value: TeamScope) {
    if (!hasSelectedScope) selectScope(value)
  }

  return { scope, selectedTeamName, selectScope, initializeScope }
}
