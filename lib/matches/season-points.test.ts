import { describe, it, expect, vi } from 'vitest'
import { awardSeasonPoints } from './season-points'

vi.mock('@/lib/coins/service', () => ({ recordCoinTransaction: vi.fn() }))
vi.mock('@/lib/membership/xp', () => ({ awardXP: vi.fn() }))
vi.mock('@/lib/achievements/unlock', () => ({ checkAndUnlockAchievements: vi.fn() }))

function fakeAdmin(opts: {
  tournament: { id: string; tournament_type: string; season_id: string | null; format?: string }
  registrations: { player_id: string }[]
  matches: { round: string; status: string; player_a_id: string | null; player_b_id: string | null; score_a: number | null; score_b: number | null }[]
  groupId?: string
  memberships?: { player_id: string; wins: number; draws: number; losses: number; goals_for: number; goals_against: number; points: number }[]
}) {
  const upserts: Record<string, unknown>[] = []
  return {
    client: {
      from(table: string) {
        if (table === 'tournaments') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.tournament }) }) }) }
        if (table === 'tournament_registrations') return { select: () => ({ eq: () => ({ eq: async () => ({ data: opts.registrations }) }) }) }
        if (table === 'matches') return { select: () => ({ eq: async () => ({ data: opts.matches }) }) }
        if (table === 'groups') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.groupId ? { id: opts.groupId } : null }) }) }) }
        if (table === 'group_memberships') return { select: () => ({ eq: async () => ({ data: opts.memberships ?? [] }) }) }
        if (table === 'season_ranking_points') return { upsert: async (rows: Record<string, unknown>[]) => { upserts.push(...rows); return { data: null, error: null } } }
        throw new Error(`unexpected table ${table}`)
      },
    },
    upserts,
  }
}

const championMatch = { round: 'final', status: 'completed', player_a_id: 'winner', player_b_id: 'loser', score_a: 3, score_b: 1 }

describe('awardSeasonPoints', () => {
  it('writes season_ranking_points AND awards placement coins/xp for a community_club tournament', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    const { client, upserts } = fakeAdmin({
      tournament: { id: 't1', tournament_type: 'community_club', season_id: 's1' },
      registrations: [{ player_id: 'winner' }, { player_id: 'loser' }],
      matches: [championMatch],
    })
    await awardSeasonPoints(client as never, 't1')
    expect(upserts.length).toBe(2)
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'winner', 500, 'tournament_placement', 't1')
  })

  it('awards placement coins/xp for a champions_cup tournament even though it writes no season_ranking_points', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    vi.mocked(recordCoinTransaction).mockClear()
    const { client, upserts } = fakeAdmin({
      tournament: { id: 't2', tournament_type: 'champions_cup', season_id: null },
      registrations: [{ player_id: 'winner' }, { player_id: 'loser' }],
      matches: [championMatch],
    })
    await awardSeasonPoints(client as never, 't2')
    expect(upserts.length).toBe(0)
    // Champions Cup gets its own, higher reward scale (Task 4.3) — not
    // community_club's 500, which this assertion used to (incorrectly)
    // expect before Champions Cup had its own table.
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'winner', 2000, 'tournament_placement', 't2')
  })

  it('awards Champions Cup its own full placement table, not Community Club\'s', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    const { awardXP } = await import('@/lib/membership/xp')
    vi.mocked(recordCoinTransaction).mockClear()
    vi.mocked(awardXP).mockClear()
    const { client } = fakeAdmin({
      tournament: { id: 't4', tournament_type: 'champions_cup', season_id: null },
      registrations: [{ player_id: 'winner' }, { player_id: 'loser' }],
      matches: [championMatch],
    })
    await awardSeasonPoints(client as never, 't4')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'winner', 2000, 'tournament_placement', 't4')
    expect(awardXP).toHaveBeenCalledWith(client, 'winner', 3000, 'tournament_placement', 't4')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'loser', 1200, 'tournament_placement', 't4')
    expect(awardXP).toHaveBeenCalledWith(client, 'loser', 2000, 'tournament_placement', 't4')
  })

  it('uses Masters\' own placement table for a non-advancer, where it diverges from Community Club\'s', async () => {
    // COMMUNITY_CLUB_PLACEMENT.non_advancer = 17 (PLACEMENT_COINS has no
    // entry for 17 — the pre-fix bug silently awarded nothing to a Masters
    // non-advancer). MASTERS_PLACEMENT.non_advancer = 9, which DOES have a
    // real coin reward (30). This is where the two tables genuinely diverge
    // — every band from champion through round_of_16 resolves to the same
    // numeric placement in both tables today. (PLACEMENT_XP has no entry
    // for placement 9 at all — a separate, pre-existing gap unrelated to
    // this fix, so no XP assertion here; only coins meaningfully diverge.)
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    vi.mocked(recordCoinTransaction).mockClear()
    const { client } = fakeAdmin({
      tournament: { id: 't5', tournament_type: 'masters', season_id: 's1' },
      registrations: [{ player_id: 'winner' }, { player_id: 'loser' }, { player_id: 'bystander' }],
      matches: [championMatch], // bystander never appears in any match -> non_advancer
    })
    await awardSeasonPoints(client as never, 't5')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'bystander', 30, 'tournament_placement', 't5')
  })

  it('awards points by final standings rank, not bracket band, for a round_robin tournament', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    vi.mocked(recordCoinTransaction).mockClear()
    // Player A: 6 points (2 wins) -> rank 1 -> pointsForRoundRobinRank(1) = 100
    // Player B: 3 points (1 win, 1 loss) -> rank 2 -> 70
    // Player C: 0 points (2 losses) -> rank 3 -> 45
    const { client, upserts } = fakeAdmin({
      tournament: { id: 't6', tournament_type: 'community_club', season_id: 's1', format: 'round_robin' },
      registrations: [{ player_id: 'a' }, { player_id: 'b' }, { player_id: 'c' }],
      matches: [], // round_robin never reaches bandsForPlacements — matches unused on this path
      groupId: 'g1',
      memberships: [
        { player_id: 'a', wins: 2, draws: 0, losses: 0, goals_for: 4, goals_against: 1, points: 6 },
        { player_id: 'b', wins: 1, draws: 0, losses: 1, goals_for: 3, goals_against: 3, points: 3 },
        { player_id: 'c', wins: 0, draws: 0, losses: 2, goals_for: 1, goals_against: 4, points: 0 },
      ],
    })
    await awardSeasonPoints(client as never, 't6')
    expect(upserts).toEqual(
      expect.arrayContaining([
        { season_id: 's1', player_id: 'a', tournament_id: 't6', points: 100, placement: 1 },
        { season_id: 's1', player_id: 'b', tournament_id: 't6', points: 70, placement: 2 },
        { season_id: 's1', player_id: 'c', tournament_id: 't6', points: 45, placement: 3 },
      ]),
    )
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'a', 500, 'tournament_placement', 't6')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'b', 300, 'tournament_placement', 't6')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'c', 150, 'tournament_placement', 't6')
  })
})

describe('awardSeasonPoints — team-vs-team (knockout) tournaments', () => {
  it('expands a squad champion band to every roster member', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    vi.mocked(recordCoinTransaction).mockClear()
    const upserts: Record<string, unknown>[] = []
    const client = {
      from(table: string) {
        if (table === 'tournaments') {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 't1', tournament_type: 'community_club', season_id: 's1', entry_unit: 'squad', format: 'group_knockout' } }) }) }) }
        }
        if (table === 'tournament_registrations') {
          return { select: () => ({ eq: () => ({ eq: async () => ({ data: [{ player_id: 'a1' }, { player_id: 'a2' }, { player_id: 'b1' }] }) }) }) }
        }
        if (table === 'squad_members') {
          return { select: () => ({ eq: async () => ({ data: [{ player_id: 'a1', squad_id: 'sqA' }, { player_id: 'a2', squad_id: 'sqA' }, { player_id: 'b1', squad_id: 'sqB' }] }) }) }
        }
        if (table === 'matches') {
          return { select: () => ({ eq: async () => ({ data: [{ round: 'final', status: 'completed', player_a_id: null, player_b_id: null, team_a_id: 'sqA', team_b_id: 'sqB', score_a: 2, score_b: 1 }] }) }) }
        }
        if (table === 'season_ranking_points') {
          return { upsert: async (rows: Record<string, unknown>[]) => { upserts.push(...rows); return { data: null, error: null } } }
        }
        throw new Error(`unexpected table ${table}`)
      },
    }
    await awardSeasonPoints(client as never, 't1')
    expect(upserts.filter((u) => u.player_id === 'a1' || u.player_id === 'a2')).toHaveLength(2)
    expect(upserts.find((u) => u.player_id === 'a1')).toMatchObject({ points: 100, placement: 1 }) // champion, community_club
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'a1', 500, 'tournament_placement', 't1')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'a2', 500, 'tournament_placement', 't1')
  })
})

describe('awardSeasonPoints — team-vs-team (round_robin) tournaments', () => {
  it('expands a squad standing row to every roster member', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    vi.mocked(recordCoinTransaction).mockClear()
    const client = {
      from(table: string) {
        if (table === 'tournaments') {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 't1', tournament_type: 'community_club', season_id: null, entry_unit: 'squad', format: 'round_robin' } }) }) }) }
        }
        if (table === 'tournament_registrations') {
          return { select: () => ({ eq: () => ({ eq: async () => ({ data: [{ player_id: 'a1' }, { player_id: 'a2' }] }) }) }) }
        }
        if (table === 'groups') {
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'g1' } }) }) }) }
        }
        if (table === 'group_memberships') {
          return { select: () => ({ eq: async () => ({ data: [{ player_id: null, team_id: 'sqA', wins: 3, draws: 0, losses: 0, goals_for: 9, goals_against: 2, points: 9 }] }) }) }
        }
        if (table === 'squad_members') {
          return { select: () => ({ eq: async () => ({ data: [{ player_id: 'a1' }, { player_id: 'a2' }] }) }) }
        }
        throw new Error(`unexpected table ${table}`)
      },
    }
    await awardSeasonPoints(client as never, 't1')
    expect(recordCoinTransaction).toHaveBeenCalledTimes(2)
    expect(vi.mocked(recordCoinTransaction).mock.calls.map((c) => c[1]).sort()).toEqual(['a1', 'a2'])
  })
})

describe('awardSeasonPoints — intergroup', () => {
  it('places players by the general table and writes no season points without a season', async () => {
    const { recordCoinTransaction } = await import('@/lib/coins/service')
    vi.mocked(recordCoinTransaction).mockClear()
    const { client, upserts } = fakeAdmin({
      tournament: { id: 't7', tournament_type: 'open', season_id: null, format: 'intergroup' },
      registrations: [{ player_id: 'a' }, { player_id: 'b' }],
      matches: [],
      groupId: 'g1',
      memberships: [
        { player_id: 'b', wins: 0, draws: 0, losses: 1, goals_for: 0, goals_against: 2, points: 0 },
        { player_id: 'a', wins: 1, draws: 0, losses: 0, goals_for: 2, goals_against: 0, points: 3 },
      ],
    })
    await awardSeasonPoints(client as never, 't7')
    expect(upserts).toEqual([])
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'a', 500, 'tournament_placement', 't7')
    expect(recordCoinTransaction).toHaveBeenCalledWith(client, 'b', 300, 'tournament_placement', 't7')
    expect(recordCoinTransaction).toHaveBeenCalledTimes(2)
  })
})
