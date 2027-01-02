import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isSameSite } from './same-site'

const check = (headers: Record<string, string>) => isSameSite(new Headers(headers))

beforeEach(() => vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://sentinelxesports.com.ng'))

describe('isSameSite', () => {
  it('accepts our own pages', () => {
    expect(check({ origin: 'https://sentinelxesports.com.ng' })).toBe(true)
    expect(check({ origin: 'https://www.sentinelxesports.com.ng' })).toBe(true)
    expect(check({ origin: 'http://localhost:3000', host: 'localhost:3000' })).toBe(true)
    expect(check({ 'sec-fetch-site': 'same-origin' })).toBe(true)
  })

  it('refuses other sites and callers that say nothing', () => {
    expect(check({ origin: 'https://evil.example' })).toBe(false)
    expect(check({ origin: 'null' })).toBe(false)
    expect(check({ origin: 'https://sentinelxesports.com.ng', 'sec-fetch-site': 'cross-site' })).toBe(false)
    expect(check({})).toBe(false)
  })
})
