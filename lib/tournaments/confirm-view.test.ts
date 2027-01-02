import { describe, it, expect } from 'vitest'
import { loadPendingConfirmations } from './confirm-view'

function admin(opts: { invitationOnly?: boolean; drawn?: boolean }) {
  const rows = [{
    id: 'r1', tournament_id: 't1', confirm_requested_at: new Date().toISOString(),
    tournament: { title: 'Cup', slug: 'cup', status: 'registration_closed', invitation_only: !!opts.invitationOnly,
      tournament_start: new Date(Date.now() + 48 * 3_600_000).toISOString() },
  }]
  return {
    from: (table: string) => {
      const data = table === 'tournament_registrations' ? rows : table === 'matches' && opts.drawn ? [{ id: 'm1' }] : []
      const q: Record<string, unknown> = {}
      for (const name of ['select', 'eq', 'is', 'not', 'limit']) q[name] = () => q
      q.then = (resolve: (v: unknown) => void) => resolve({ data, error: null })
      return q
    },
  } as never
}

describe('loadPendingConfirmations', () => {
  it('lists an entry waiting for an answer', async () => {
    expect(await loadPendingConfirmations(admin({}), 'p1')).toHaveLength(1)
  })
  it('shows nothing once the cup is drawn, when a release would be refused', async () => {
    expect(await loadPendingConfirmations(admin({ drawn: true }), 'p1')).toEqual([])
  })
  it('shows nothing for an invitation cup', async () => {
    expect(await loadPendingConfirmations(admin({ invitationOnly: true }), 'p1')).toEqual([])
  })
})
