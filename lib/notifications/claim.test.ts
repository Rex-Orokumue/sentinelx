import { describe, it, expect, vi } from 'vitest'
import { claimNotification } from './claim'

function admin(result: { data: unknown; error?: unknown }) {
  const upsert = vi.fn(() => ({ select: () => ({ maybeSingle: async () => result }) }))
  return { client: { from: () => ({ upsert }) } as never, upsert }
}

describe('claimNotification', () => {
  const input = { playerId: 'p1', type: 'fixture_reminder' as const, key: 'reminder15:m1:p1' }

  it('claims a key the first time', async () => {
    const a = admin({ data: { id: 'n1' } })
    expect(await claimNotification(a.client, input)).toBe(true)
    expect(a.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ player_id: 'p1', type: 'fixture_reminder', dedupe_key: 'reminder15:m1:p1', status: 'skipped' }),
      { onConflict: 'dedupe_key', ignoreDuplicates: true },
    )
  })

  it('refuses a key that was already claimed, and refuses on error', async () => {
    expect(await claimNotification(admin({ data: null }).client, input)).toBe(false)
    expect(await claimNotification(admin({ data: null, error: { message: 'x' } }).client, input)).toBe(false)
  })
})
