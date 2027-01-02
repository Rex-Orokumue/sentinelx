import { describe, it, expect } from 'vitest'
import { promoSteps, PROMO_STEPS } from './promo-schedule'

const dates = {
  registrationStart: '2027-01-04T08:00:00.000Z', registrationEnd: '2027-01-10T20:00:00.000Z',
  tournamentStart: '2027-01-11T17:00:00.000Z', tournamentEnd: '2027-01-17T20:00:00.000Z',
}
const due = (key: string, d = dates) => promoSteps(d, new Date('2027-01-01T00:00:00Z')).find((s) => s.step_key === key)?.due_at

describe('promoSteps', () => {
  it('creates every default step with its due time', () => {
    expect(promoSteps(dates, new Date())).toHaveLength(PROMO_STEPS.length)
    expect(due('announce_community')).toBe('2027-01-04T08:00:00.000Z')
    expect(due('poster_status')).toBe('2027-01-04T08:00:00.000Z')
    expect(due('partner_groups')).toBe('2027-01-05T08:00:00.000Z')
    expect(due('reminder')).toBe('2027-01-08T20:00:00.000Z')
    expect(due('last_call')).toBe('2027-01-10T14:00:00.000Z')
    expect(due('post_draw')).toBe('2027-01-11T17:00:00.000Z')
    expect(due('round_results')).toBe('2027-01-12T17:00:00.000Z')
    expect(due('winners')).toBe('2027-01-17T20:00:00.000Z')
  })
  it('never dates a step before registration opens', () => {
    const short = { ...dates, registrationEnd: '2027-01-04T12:00:00.000Z' }
    expect(due('reminder', short)).toBe(dates.registrationStart)
    expect(due('last_call', short)).toBe(dates.registrationStart)
  })
  it('uses now for a missing start and skips steps with no date', () => {
    const steps = promoSteps({ registrationStart: null, registrationEnd: null, tournamentStart: null, tournamentEnd: null }, new Date('2027-01-02T00:00:00Z'))
    expect(steps.map((s) => s.step_key)).toEqual(['announce_community', 'poster_status', 'partner_groups'])
    expect(steps[0].due_at).toBe('2027-01-02T00:00:00.000Z')
  })
})
