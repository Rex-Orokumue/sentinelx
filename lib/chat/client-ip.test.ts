import { describe, expect, it } from 'vitest'
import { clientIp } from './client-ip'

const ip = (value?: string) => clientIp(new Headers(value === undefined ? {} : { 'x-forwarded-for': value }))

describe('clientIp', () => {
  it('takes the last entry, which our proxy appends', () => {
    expect(ip('41.58.1.2')).toBe('41.58.1.2')
    expect(ip('forged, 41.58.1.2')).toBe('41.58.1.2')
    expect(ip('a, b , 41.58.1.2 ')).toBe('41.58.1.2')
  })

  it('is null without a usable entry', () => {
    expect(ip()).toBeNull()
    expect(ip('')).toBeNull()
    expect(ip('forged, ')).toBeNull()
  })
})
