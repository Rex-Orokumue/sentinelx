import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLimiter } from './limiter'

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
