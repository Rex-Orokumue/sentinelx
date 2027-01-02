import { beforeEach, describe, it, expect, vi } from 'vitest'

const notifyBoth = vi.fn(async (..._a: unknown[]) => {})
const claim = vi.fn(async (..._a: unknown[]) => true)
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: (...a: unknown[]) => notifyBoth(...a) }))
vi.mock('@/lib/notifications/claim', () => ({ claimNotification: (...a: unknown[]) => claim(...a) }))

import { performProposeTimes, performRespond, performWithdraw } from './scheduling-service'

const DAY = new Date(Date.now() - 3_600_000).toISOString()
const slot = new Date(Date.now() + 3 * 3_600_000).toISOString()

const solo = {
  id: 'm1', status: 'scheduled', scheduled_at: DAY,
  player_a_id: 'p1', player_b_id: 'p2', team_a_id: null, team_b_id: null,
  player_a: { username: 'ada', display_name: 'Ada' }, player_b: { username: 'bo', display_name: 'Bo' },
  team_a: null, team_b: null,
  tournament: { title: 'Cup', round_gap_days: 2 },
}
const squad = {
  ...solo, player_a_id: null, player_b_id: null, player_a: null, player_b: null,
  team_a_id: 'sa', team_b_id: 'sb',
  team_a: { name: 'Alpha', captain_id: 'cap-a' }, team_b: { name: 'Beta', captain_id: 'cap-b' },
}

function userClient(match: unknown, squadMember = false) {
  return {
    from: (table: string) => {
      if (table === 'matches') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: match }) }) }) }
      if (table === 'squad_members') return { select: () => ({ in: () => ({ eq: async () => ({ count: squadMember ? 1 : 0 }) }) }) }
      throw new Error(`unexpected table ${table}`)
    },
  } as never
}
function adminClient(data: unknown, error: unknown = null) {
  const rpc = vi.fn(async () => ({ data, error }))
  return { client: { rpc } as never, rpc }
}

beforeEach(() => {
  notifyBoth.mockClear()
  claim.mockClear()
  claim.mockResolvedValue(true)
})

describe('performProposeTimes', () => {
  it('rejects a non-participant before any write', async () => {
    const a = adminClient({ status: 'ok' })
    expect(await performProposeTimes(userClient(solo), a.client, 'stranger', 'm1', [slot])).toEqual({ ok: false, errorCode: 'not_participant' })
    expect(a.rpc).not.toHaveBeenCalled()
  })

  it('lets only the captain act for a squad', async () => {
    const a = adminClient({ status: 'ok', set_id: 's1', side: 'a' })
    expect(await performProposeTimes(userClient(squad, true), a.client, 'member', 'm1', [slot])).toEqual({ ok: false, errorCode: 'not_captain' })
    expect(a.rpc).not.toHaveBeenCalled()
    expect(await performProposeTimes(userClient(squad, true), a.client, 'cap-a', 'm1', [slot])).toEqual({ ok: true })
  })

  it('rejects bad slots before any write', async () => {
    const a = adminClient({ status: 'ok' })
    const far = new Date(Date.now() + 10 * 86_400_000).toISOString()
    expect(await performProposeTimes(userClient(solo), a.client, 'p1', 'm1', [far])).toEqual({ ok: false, errorCode: 'bad_slots' })
    expect(a.rpc).not.toHaveBeenCalled()
  })

  it('refuses a match with no day or already resolved', async () => {
    const a = adminClient({ status: 'ok' })
    for (const m of [{ ...solo, scheduled_at: null }, { ...solo, status: 'completed' }])
      expect(await performProposeTimes(userClient(m), a.client, 'p1', 'm1', [slot])).toEqual({ ok: false, errorCode: 'not_schedulable' })
  })

  it('calls the function and tells the other side once', async () => {
    const a = adminClient({ status: 'ok', set_id: 's1', side: 'a' })
    expect(await performProposeTimes(userClient(solo), a.client, 'p1', 'm1', [slot])).toEqual({ ok: true })
    expect(a.rpc).toHaveBeenCalledWith('propose_match_times', { p_match: 'm1', p_actor: 'p1', p_slots: [slot] })
    expect(claim).toHaveBeenCalledWith(a.client, { playerId: 'p2', type: 'fixture_assigned', key: 'match_proposal:s1:p2' })
    expect(notifyBoth).toHaveBeenCalledTimes(1)
    expect(notifyBoth.mock.calls[0]?.[0]).toBe('p2')
    expect(notifyBoth.mock.calls[0]?.[1]).toEqual({ type: 'match_time_proposed', fromName: 'Ada', tournament: 'Cup' })
  })

  it('does not notify twice for one set', async () => {
    claim.mockResolvedValue(false)
    await performProposeTimes(userClient(solo), adminClient({ status: 'ok', set_id: 's1' }).client, 'p1', 'm1', [slot])
    expect(notifyBoth).not.toHaveBeenCalled()
  })

  it('passes known refusals through and hides database errors', async () => {
    expect(await performProposeTimes(userClient(solo), adminClient({ status: 'limit_reached' }).client, 'p1', 'm1', [slot])).toEqual({ ok: false, errorCode: 'limit_reached' })
    expect(await performProposeTimes(userClient(solo), adminClient(null, { message: 'relation x does not exist' }).client, 'p1', 'm1', [slot])).toEqual({ ok: false, errorCode: 'failed' })
    expect(await performProposeTimes(userClient(solo), adminClient({ status: 'weird' }).client, 'p1', 'm1', [slot])).toEqual({ ok: false, errorCode: 'failed' })
    expect(notifyBoth).not.toHaveBeenCalled()
  })
})

describe('performRespond', () => {
  it('tells the proposer when a time is accepted', async () => {
    const a = adminClient({ status: 'ok', proposed_by: 'p1', agreed_at: '2027-03-05T19:00:00+00:00' })
    expect(await performRespond(userClient(solo), a.client, 'p2', 'm1', 'pr1', 'accept')).toEqual({ ok: true })
    expect(a.rpc).toHaveBeenCalledWith('respond_match_time', { p_match: 'm1', p_actor: 'p2', p_proposal: 'pr1', p_action: 'accept' })
    expect(claim).toHaveBeenCalledWith(a.client, { playerId: 'p1', type: 'fixture_assigned', key: 'match_agreed:pr1:p1' })
    expect(notifyBoth.mock.calls[0]?.[0]).toBe('p1')
    expect(notifyBoth.mock.calls[0]?.[1]).toMatchObject({ type: 'match_time_agreed', opponent: 'Bo', tournament: 'Cup' })
  })

  it('says nothing when a set is declined', async () => {
    await performRespond(userClient(solo), adminClient({ status: 'ok', proposed_by: 'p1' }).client, 'p2', 'm1', 'pr1', 'decline')
    expect(notifyBoth).not.toHaveBeenCalled()
  })

  it('rejects a non-participant', async () => {
    const a = adminClient({ status: 'ok' })
    expect(await performRespond(userClient(solo), a.client, 'x', 'm1', 'pr1', 'accept')).toEqual({ ok: false, errorCode: 'not_participant' })
    expect(a.rpc).not.toHaveBeenCalled()
  })
})

describe('performWithdraw', () => {
  it('withdraws the caller side set', async () => {
    const a = adminClient({ status: 'ok' })
    expect(await performWithdraw(userClient(solo), a.client, 'p1', 'm1')).toEqual({ ok: true })
    expect(a.rpc).toHaveBeenCalledWith('withdraw_match_times', { p_match: 'm1', p_actor: 'p1' })
  })
})
