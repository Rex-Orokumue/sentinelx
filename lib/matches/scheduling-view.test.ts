import { describe, it, expect } from 'vitest'
import { getMatchScheduling } from './scheduling-view'

function client(rows: unknown[]) {
  return { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: rows }) }) }) }) } as never
}

const now = new Date('2027-03-05T09:00:00.000Z')
const match = {
  id: 'm1', scheduledAt: '2027-03-04T23:00:00.000Z', agreedAt: null, roundGapDays: 1,
  playerAId: 'p1', playerBId: 'p2', captainAId: null, captainBId: null,
}
const row = { id: 'pr1', set_id: 's1', proposer_side: 'a', slot_at: '2027-03-05T19:00:00+00:00', status: 'pending', created_at: '2027-03-05T08:00:00+00:00' }

describe('getMatchScheduling', () => {
  it('gives each side its own view with WAT labels and suggestions', async () => {
    const mine = await getMatchScheduling(client([row]), { userId: 'p1', now, match })
    expect(mine.card).toMatchObject({ view: 'waiting', canAct: true, agreedLabel: null })
    expect(mine.card.pending).toEqual([{ id: 'pr1', label: 'Fri 20:00' }])
    const theirs = await getMatchScheduling(client([row]), { userId: 'p2', now, match })
    expect(theirs.card.view).toBe('received')
    expect(theirs.card.suggestions.map((s) => s.label)).toEqual(['Fri 18:00', 'Fri 20:00', 'Fri 21:30'])
    expect(theirs.card.customMin).toBe('2027-03-05T00:00')
    expect(theirs.card.customMax).toBe('2027-03-05T23:59')
  })

  it('shows a squad member the proposals but no controls', async () => {
    const squad = { ...match, playerAId: null, playerBId: null, captainAId: 'cap-a', captainBId: 'cap-b' }
    expect((await getMatchScheduling(client([row]), { userId: 'member', now, match: squad })).card.canAct).toBe(false)
    expect((await getMatchScheduling(client([row]), { userId: 'cap-b', now, match: squad })).card).toMatchObject({ canAct: true, view: 'received' })
  })
})
