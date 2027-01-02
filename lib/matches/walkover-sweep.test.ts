import { describe, it, expect, beforeEach } from 'vitest'
import { proposeWalkovers } from './walkover-sweep'

type Row = Record<string, unknown>
let db: Record<string, Row[]>
const writes: { table: string; patch: Row }[] = []
const failing = new Set<string>()

function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let patch: Row | null = null
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), q)
  q.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q)
  q.not = (c: string) => (filters.push((r) => r[c] != null), q)
  q.update = (p: Row) => ((patch = p), q)
  q.then = (resolve: (v: unknown) => void) => {
    if (failing.has(table)) return resolve({ data: null, error: { message: 'read failed' } })
    const hit = (db[table] ?? []).filter((r) => filters.every((f) => f(r)))
    if (patch) {
      writes.push({ table, patch })
      hit.forEach((r) => Object.assign(r, patch))
    }
    resolve({ data: hit, error: null })
  }
  return q
}
const admin = { from } as never
const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

const match = (over: Row = {}): Row => ({
  id: 'm1', tournament_id: 't1', status: 'scheduled', noshow_flagged_at: at(-1), scheduled_at: at(-72), play_by: at(-2),
  player_a_id: 'pa', player_b_id: 'pb', team_a_id: null, team_b_id: null,
  walkover_proposed_side: null, walkover_proposed_reason: null,
  player_a: { display_name: 'Ada', username: 'ada' }, player_b: { display_name: 'Bayo', username: 'bayo' },
  team_a: null, team_b: null, match_results: [{ count: 0 }], ...over,
})

beforeEach(() => {
  writes.length = 0
  failing.clear()
  db = { matches: [match()], match_check_ins: [{ match_id: 'm1', player_id: 'pa' }], match_noshow_reports: [], squad_members: [] }
})

describe('proposeWalkovers', () => {
  it('records the proposal and nothing else', async () => {
    expect(await proposeWalkovers(admin)).toEqual({ proposed: 1 })
    expect(writes).toHaveLength(1)
    expect(writes[0].table).toBe('matches')
    expect(Object.keys(writes[0].patch).sort()).toEqual(['walkover_proposed_at', 'walkover_proposed_reason', 'walkover_proposed_side'])
    expect(db.matches[0]).toMatchObject({ walkover_proposed_side: 'a', walkover_proposed_reason: 'sole_check_in', status: 'scheduled' })
  })

  it('does not write again when nothing changed', async () => {
    await proposeWalkovers(admin)
    expect(await proposeWalkovers(admin)).toEqual({ proposed: 0 })
    expect(writes).toHaveLength(1)
  })

  it('updates the proposal when the evidence changes', async () => {
    await proposeWalkovers(admin)
    db.match_check_ins.push({ match_id: 'm1', player_id: 'pb' })
    expect(await proposeWalkovers(admin)).toEqual({ proposed: 1 })
    expect(db.matches[0]).toMatchObject({ walkover_proposed_side: 'none', walkover_proposed_reason: 'both_present_no_result' })
  })

  it('waits for the deadline, and leaves matches with a result alone', async () => {
    db.matches = [match({ play_by: at(2) }), match({ id: 'm2', match_results: [{ count: 1 }] })]
    expect(await proposeWalkovers(admin)).toEqual({ proposed: 0 })
    expect(writes).toEqual([])
  })

  it('proposes nothing before an agreed kick-off has passed', async () => {
    db.matches = [match({ agreed_at: at(5) })]
    db.match_check_ins = []
    expect(await proposeWalkovers(admin)).toEqual({ proposed: 0 })
    expect(writes).toEqual([])
  })

  it('counts a squad as present when any member checked in', async () => {
    db.matches = [match({ player_a_id: null, player_b_id: null, team_a_id: 'ta', team_b_id: 'tb', team_a: { name: 'Lions' }, team_b: { name: 'Hawks' } })]
    db.squad_members = [{ squad_id: 'ta', player_id: 'a2' }, { squad_id: 'tb', player_id: 'b2' }]
    db.match_check_ins = [{ match_id: 'm1', player_id: 'b2' }]
    await proposeWalkovers(admin)
    expect(db.matches[0]).toMatchObject({ walkover_proposed_side: 'b' })
  })

  it('writes nothing when the check-ins cannot be read, instead of blaming a player', async () => {
    failing.add('match_check_ins')
    await expect(proposeWalkovers(admin)).rejects.toThrow(/unreadable/)
    expect(writes).toHaveLength(0)
  })

  it('does not record a proposal for a match that is no longer open', async () => {
    db.matches[0].status = 'completed'
    expect(await proposeWalkovers(admin)).toEqual({ proposed: 0 })
    expect(writes).toHaveLength(0)
  })
})
