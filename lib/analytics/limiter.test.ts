import { describe, expect, it } from 'vitest'
import { createLimiter } from './limiter'

const options = { perKey: 3, global: 5, windowMs: 1000 }

describe('createLimiter', () => {
  it('limits each key and recovers as the window slides', () => {
    const limiter = createLimiter(options)
    expect([0, 100, 200, 300].map((t) => limiter.allow('a', t))).toEqual([true, true, true, false])
    expect(limiter.allow('a', 1001)).toBe(true) // the hit at 0 has expired
    expect(limiter.allow('a', 1002)).toBe(false) // the hit at 100 has not
  })

  it('has a ceiling across all keys', () => {
    const limiter = createLimiter(options)
    const results = ['a', 'b', 'c', 'd', 'e', 'f'].map((key) => limiter.allow(key, 0))
    expect(results).toEqual([true, true, true, true, true, false])
  })

  it('forgets idle keys and never remembers refused ones', () => {
    const limiter = createLimiter(options)
    for (let i = 0; i < 100; i++) limiter.allow(`k${i}`, 0)
    expect(limiter.size()).toBe(5)
    limiter.allow('later', 5000)
    expect(limiter.size()).toBe(1)
  })
})
