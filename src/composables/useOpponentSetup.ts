import { computed, onMounted, ref, type Ref } from 'vue'
import type { useLocale } from '../i18n/useLocale'
import { useOpponentTeams } from './useOpponentTeams'

export type OpponentPlayerDraft = { id: string; name: string; jerseyNumber: string }

export function useOpponentSetup(options: {
  props: { rosterProfile?: unknown }
  t: ReturnType<typeof useLocale>['t']
  manualOpponentName: Ref<string>
}) {
  const { props, t, manualOpponentName } = options
  const { teams: opponentTeams, refreshOpponentTeams } = useOpponentTeams()
  const opponentTeamName = ref('')
  const newOpponentPlayer = (): OpponentPlayerDraft => ({ id: crypto.randomUUID(), name: '', jerseyNumber: '' })
  const opponentPlayers = ref<OpponentPlayerDraft[]>(
    Array.from({ length: 5 }, (_, index) => ({
      id: crypto.randomUUID(),
      name: t('teamSetup.defaultOpponentPlayer', { number: index + 4 }),
      jerseyNumber: String(index + 4),
    })),
  )
  const practiceOpponentName = computed(() => opponentTeamName.value.trim() || manualOpponentName.value.trim())
  const enteredOpponentPlayers = computed(() =>
    opponentPlayers.value.filter((player) => player.name.trim() || player.jerseyNumber),
  )
  const opponentError = computed(() => {
    if (!manualOpponentName.value.trim()) return t('teamSetup.opponentNameRequired')
    const entered = enteredOpponentPlayers.value
    if (entered.some((player) => !player.name.trim() || !/^\d{1,2}$/.test(player.jerseyNumber))) {
      return t('teamSetup.participantDetailsRequired')
    }
    if (entered.length < 2) return t('teamSetup.opponentMinPlayers')
    if (new Set(entered.map((player) => Number(player.jerseyNumber))).size !== entered.length)
      return t('teamSetup.duplicateNumbers')
    return ''
  })

  onMounted(() => {
    if (!props.rosterProfile) void refreshOpponentTeams()
  })

  return {
    opponentTeamName,
    opponentTeams,
    opponentPlayers,
    enteredOpponentPlayers,
    opponentError,
    newOpponentPlayer,
    practiceOpponentName,
  }
}
