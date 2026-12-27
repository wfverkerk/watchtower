import { afterEach, describe, expect, it, vi } from 'vitest'
import { reportDebug, reportError, reportWarning } from './logger'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('logger', () => {
  it('preserves message and cause while appending optional context', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cause = new Error('offline')
    const context = { matchId: 'match-1' }

    reportError('Failed to sync.', cause, context)
    reportWarning('Retrying later.')

    expect(error).toHaveBeenCalledWith('Failed to sync.', cause, context)
    expect(warning).toHaveBeenCalledWith('Retrying later.')
  })

  it('never delays or throws for development diagnostics', () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    expect(() => reportDebug('Live state skipped.', { reason: 'offline' })).not.toThrow()
    if (import.meta.env.DEV) {
      expect(debug).toHaveBeenCalledWith('Live state skipped.', { reason: 'offline' })
    } else {
      expect(debug).not.toHaveBeenCalled()
    }
  })
})
