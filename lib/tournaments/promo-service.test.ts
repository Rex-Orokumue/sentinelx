import { describe, it, expect, beforeEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'
import { createPromoSteps, getPromoKit } from './promo-service'

const now = new Date('2027-01-04T09:00:00Z')
const dates = { registrationStart: '2027-01-04T08:00:00Z', registrationEnd: '2027-01-10T20:00:00Z', tournamentStart: '2027-01-11T17:00:00Z', tournamentEnd: '2027-01-17T20:00:00Z' }
const tables: Record<string, Record<string, unknown>[]> = {}
let admin: never

beforeEach(() => {
  tables.tournament_promo_steps = []
  tables.tournaments = [{
    id: 'c1', slug: 'dls-cup', title: 'DLS Cup', status: 'registration_open', registration_fee: 500, prize_pool: 6000, max_players: 4,
    registration_end: dates.registrationEnd, game: { name: 'Dream League Soccer' },
  }]
  tables.tournament_registrations = [
    { tournament_id: 'c1', payment_status: 'paid' }, { tournament_id: 'c1', payment_status: 'pending' }, { tournament_id: 'other', payment_status: 'paid' },
  ]
  admin = fakeSupabase(tables).client as never
})

describe('createPromoSteps', () => {
  it('creates the default steps once, keeping ticks on a second publish', async () => {
    await createPromoSteps(admin, 'c1', dates, now)
    expect(tables.tournament_promo_steps).toHaveLength(8)
    expect(tables.tournament_promo_steps[0]).toMatchObject({ tournament_id: 'c1', step_key: 'announce_community', due_at: '2027-01-04T08:00:00.000Z' })
    tables.tournament_promo_steps[0].done_at = 'x'
    await createPromoSteps(admin, 'c1', dates, now)
    expect(tables.tournament_promo_steps).toHaveLength(8)
    expect(tables.tournament_promo_steps[0].done_at).toBe('x')
  })
})

describe('getPromoKit', () => {
  it('words the announcement with live spots left, the prize and the tagged link', async () => {
    const kit = (await getPromoKit(admin, 'c1', now))!
    expect(kit.text!.en).toContain('3 spots left')
    expect(kit.text!.en).toContain('₦6,000')
    expect(kit.text!.pcm).toContain('3 space remain')
    expect(kit.text!.en).toContain('/tournaments/dls-cup?src=wa&medium=announce')
    tables.tournament_registrations.push({ tournament_id: 'c1', payment_status: 'paid' })
    expect((await getPromoKit(admin, 'c1', now))!.text!.en).toContain('2 spots left')
  })
  it('offers no sign-up announcement once sign-up is not possible', async () => {
    expect((await getPromoKit(admin, 'c1', now))!.text).not.toBeNull()
    for (const change of [{ status: 'active' }, { status: 'cancelled' }, { invitation_only: true }, { registration_end: '2027-01-04T08:59:00Z' }]) {
      const original = { ...tables.tournaments[0] }
      Object.assign(tables.tournaments[0], change)
      const kit = (await getPromoKit(admin, 'c1', now))!
      expect(kit.text, JSON.stringify(change)).toBeNull()
      expect(kit.url).toContain('/tournaments/dls-cup')
      tables.tournaments[0] = original
    }
  })
  it('is null for an unknown cup', async () => {
    expect(await getPromoKit(admin, 'nope')).toBeNull()
  })
})
