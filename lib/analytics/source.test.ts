import { describe, expect, it } from 'vitest'
import { sourceKey } from './source'

const from = (forwarded?: string) => sourceKey(new Headers(forwarded ? { 'x-forwarded-for': forwarded } : {}))

describe('sourceKey', () => {
  it('is a hash that does not contain the address', () => {
    expect(from('41.58.1.2')).toMatch(/^src:[0-9a-f]{64}$/)
    expect(from('41.58.1.2')).not.toContain('41.58')
  })

  it('uses the last hop, so forged earlier entries change nothing', () => {
    expect(from('1.1.1.1, 41.58.1.2')).toBe(from('9.9.9.9, 41.58.1.2'))
    expect(from('41.58.1.2, 41.58.1.3')).not.toBe(from('41.58.1.2'))
  })

  it('treats one IPv6 /64 as one source', () => {
    expect(from('2001:db8:1:2:aaaa::1')).toBe(from('2001:db8:1:2::ffff'))
    expect(from('2001:db8:1:2::1')).not.toBe(from('2001:db8:1:3::1'))
    expect(from('2001:DB8::1')).toBe(from('2001:0db8:0:0:5::'))
  })

  it('keeps IPv4-mapped addresses apart', () => {
    expect(from('::ffff:41.58.1.2')).not.toBe(from('::ffff:41.58.1.3'))
  })

  it('is null when there is no address to count by', () => {
    expect(from()).toBeNull()
    expect(from(' ')).toBeNull()
  })
})
