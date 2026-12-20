import { isPracticeGame } from '../domain/game'
import {
  loadDurableLocalMatches,
  loadLocalMatches,
  updateDurableLocalMatchSubmission,
  updateLocalMatchSubmission,
} from './localMatches'
import { finishStatisticsMatch } from './statistics'
import { ensureAnonymousUser, getSupabaseClient } from './supabaseClient'

export async function submitLocalMatch(
  id: string,
  targetMatchId: string | null,
  displayName: string,
  // PRELAUNCH_LEGACY_STORAGE: remove the optional storage parameter before public deployment.
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
) {
  const client = getSupabaseClient()
  if (!client) throw new Error('Supabase is not configured.')
  const trackerId = await ensureAnonymousUser()
  const match = (storage ? loadLocalMatches(storage) : await loadDurableLocalMatches()).find((item) => item.id === id)
  if (!match) throw new Error('Local match not found.')
  if (!match.game.matchInfo?.startsAt) throw new Error('The saved match does not have a start time.')
  if (
    match.submission &&
    (match.submission.trackerId !== trackerId || match.submission.targetMatchId !== targetMatchId)
  ) {
    throw new Error('This pending submission must be retried with the original account and target.')
  }
  if (match.submission?.resultMatchId) return match.submission.resultMatchId
  const submission = { trackerId, targetMatchId }
  if (storage) updateLocalMatchSubmission(id, submission, storage)
  else await updateDurableLocalMatchSubmission(id, submission)
  const { data, error } = await client.rpc('submit_offline_match', {
    p_match_id: targetMatchId,
    p_local_id: id,
    p_game_data: match.game,
    p_starts_at: match.game.matchInfo.startsAt,
    p_display_name: displayName.trim(),
  })
  if (error) {
    if (error.code === 'P0001') {
      if (storage) updateLocalMatchSubmission(id, undefined, storage)
      else await updateDurableLocalMatchSubmission(id, undefined)
    }
    throw new Error(error.message)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data) || typeof data.match_id !== 'string')
    throw new Error('Invalid offline submission response.')
  if (storage) updateLocalMatchSubmission(id, { ...submission, resultMatchId: data.match_id }, storage)
  else await updateDurableLocalMatchSubmission(id, { ...submission, resultMatchId: data.match_id })
  return data.match_id
}

// A submitted practice game becomes team history like a finished shared game, with the submitter as official scorer.
export async function addPracticeMatchToStatistics(
  id: string,
  // PRELAUNCH_LEGACY_STORAGE: remove the optional storage parameter before public deployment.
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
) {
  const match = (storage ? loadLocalMatches(storage) : await loadDurableLocalMatches()).find((item) => item.id === id)
  if (!match) throw new Error('Local match not found.')
  const teamId = match.game.catalogTeamId
  if (!isPracticeGame(match.game) || !teamId)
    throw new Error('Only practice games of a club team can be added to the statistics.')
  const submission = match.submission
  if (!submission?.resultMatchId) throw new Error('Submit the practice game before adding it to the statistics.')
  if (submission.statisticsTeamId) return
  const trackerId = await ensureAnonymousUser()
  if (trackerId !== submission.trackerId) throw new Error('This practice game was submitted with another account.')
  await finishStatisticsMatch(submission.resultMatchId, teamId, trackerId)
  if (storage) updateLocalMatchSubmission(id, { ...submission, statisticsTeamId: teamId }, storage)
  else await updateDurableLocalMatchSubmission(id, { ...submission, statisticsTeamId: teamId })
}
