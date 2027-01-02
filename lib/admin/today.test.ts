import { describe, it, expect } from 'vitest'
import { severityOf, rankToday, visibleForRole, ageLabel, isUnderfilled, buildItem, type TodayItem } from './today'

const now = new Date('2027-01-10T12:00:00Z')
const h = (n: number) => new Date(now.getTime() + n * 3_600_000).toISOString()
const item = (o: Partial<Parameters<typeof buildItem>[0]> & { title: string }): TodayItem =>
  buildItem({ kind: 'exchange_listing', subtitle: '', createdAt: h(-1), dueAt: null, href: '/admin', ...o }, now)

describe('severityOf', () => {
  it('is overdue past the deadline, due soon within 6h, else normal', () => {
    expect(severityOf(h(-0.001), now)).toBe('overdue')
    expect(severityOf(h(0), now)).toBe('due_soon')
    expect(severityOf(h(6), now)).toBe('due_soon')
    expect(severityOf(h(6.001), now)).toBe('normal')
    expect(severityOf(null, now)).toBe('normal')
  })
})

describe('rankToday', () => {
  it('orders overdue, then due soon, then disputes, then oldest', () => {
    const ranked = rankToday([
      item({ title: 'new listing', createdAt: h(-1) }),
      item({ title: 'old listing', createdAt: h(-50) }),
      item({ title: 'dispute', kind: 'result_disputed', createdAt: h(-2) }),
      item({ title: 'due soon', kind: 'withdrawal', dueAt: h(3) }),
      item({ title: 'late', kind: 'withdrawal', dueAt: h(-1) }),
      item({ title: 'very late', kind: 'withdrawal', dueAt: h(-9) }),
    ])
    expect(ranked.map((i) => i.title)).toEqual(['very late', 'late', 'due soon', 'dispute', 'old listing', 'new listing'])
  })
})

describe('visibleForRole', () => {
  it('hides withdrawals from moderators only', () => {
    const items = [item({ title: 'w', kind: 'withdrawal' }), item({ title: 'l' })]
    expect(visibleForRole(items, 'moderator').map((i) => i.title)).toEqual(['l'])
    expect(visibleForRole(items, 'admin')).toHaveLength(2)
  })
})

describe('ageLabel', () => {
  it('words minutes, hours and days', () => {
    expect(ageLabel(h(-0.1), now)).toBe('6m')
    expect(ageLabel(h(-5), now)).toBe('5h')
    expect(ageLabel(h(-49), now)).toBe('2d')
  })
})

describe('isUnderfilled', () => {
  const cup = { status: 'registration_open', max_players: 24, registration_end: h(48), entrants: 11 }
  it('is under half full with less than three days left', () => {
    expect(isUnderfilled(cup, now)).toBe(true)
    expect(isUnderfilled({ ...cup, entrants: 12 }, now)).toBe(false)
    expect(isUnderfilled({ ...cup, registration_end: h(73) }, now)).toBe(false)
    expect(isUnderfilled({ ...cup, registration_end: h(-1) }, now)).toBe(false)
    expect(isUnderfilled({ ...cup, status: 'draft' }, now)).toBe(false)
    expect(isUnderfilled({ ...cup, max_players: null }, now)).toBe(false)
  })
})
