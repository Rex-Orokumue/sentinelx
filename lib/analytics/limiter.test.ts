import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDailyCounter, createLimiter } from './limiter'

const options = { global: 5, windowMs: 1000 }
const one = (key: string, limit = 3) => [[key, limit]] as const

afterEach(() => vi.useRealTimers())

describe('createLimiter', () => {
  it('limits each key and recovers as the window slides', () => {
    const limiter = createLimiter(options)
    expect([0, 100, 200, 300].map((t) => limiter.allow(one('a'), t))).toEqual([true, true, true, false])
    expect(limiter.allow(one('a'), 1001)).toBe(true) // the hit at 0 has expired
    expect(limiter.allow(one('a'), 1002)).toBe(false) // the hit at 100 has not
  })

  it('refuses when any of the keys is full', () => {
    const limiter = createLimiter(options)
    expect([1, 2, 3].map((n) => limiter.allow([['source', 2], [`anon${n}`, 3]], 0))).toEqual([true, true, false])
  })

  it('has a ceiling across all keys, which refused hits do not use up', () => {
    const limiter = createLimiter(options)
    for (let i = 0; i < 20; i++) limiter.allow(one('loud'), 0) // 3 accepted, 17 refused
    expect(['b', 'c', 'd'].map((key) => limiter.allow(one(key), 0))).toEqual([true, true, false])
  })

  it('never remembers refused hits', () => {
    const limiter = createLimiter(options)
    for (let i = 0; i < 100; i++) limiter.allow(one(`k${i}`), 0)
    expect(limiter.size()).toBe(5)
  })

  it('lets idle entries expire with no further traffic', () => {
    vi.useFakeTimers({ now: 0 })
    const limiter = createLimiter(options)
    limiter.allow(one('a'))
    expect(limiter.size()).toBe(1)
    vi.advanceTimersByTime(2000)
    expect(limiter.size()).toBe(0)
  })
})

describe('createDailyCounter', () => {
  const DAY = 86_400_000

  it('is full after the limit and starts again the next day', () => {
    const daily = createDailyCounter(2)
    daily.hit('a', 0)
    expect(daily.full('a', 1)).toBe(false)
    daily.hit('a', 2)
    expect(daily.full('a', 3)).toBe(true)
    expect(daily.full('b', 3)).toBe(false)
    expect(daily.full('a', DAY)).toBe(false)
    expect(daily.size()).toBe(0)
  })

  it('tracks no more than its maximum number of addresses', () => {
    const daily = createDailyCounter(1, 2)
    for (const key of ['a', 'b', 'c']) daily.hit(key, 0)
    expect(daily.size()).toBe(2)
    expect(daily.full('a', 1)).toBe(true) // tracked addresses stay limited
    expect(daily.full('c', 1)).toBe(false) // untracked ones are left to the minute limits
  })

  it('forgets yesterday with no further traffic', () => {
    vi.useFakeTimers({ now: 0 })
    const daily = createDailyCounter(2)
    daily.hit('a')
    vi.advanceTimersByTime(DAY + 3_600_000)
    expect(daily.size()).toBe(0)
  })
})
