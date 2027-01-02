import { beforeEach, describe, expect, it, vi } from 'vitest'

let count: number | null = 0
const select = vi.fn(async () => (count === null ? { count: null, error: { message: 'down' } } : { count, error: null }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select }) }) }))

beforeEach(() => {
  vi.resetModules()
  select.mockClear()
  count = 0
})

describe('events table capacity', () => {
  it('is full at 500,000 rows and warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { eventsFull } = await import('./capacity')
    count = 499_999
    expect(await eventsFull(0)).toBe(false)
    count = 500_000
    expect(await eventsFull(30_000)).toBe(false) // still the cached count
    expect(await eventsFull(60_000)).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('counts its own inserts between refreshes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { eventsFull, noteInserted } = await import('./capacity')
    count = 499_999
    expect(await eventsFull(0)).toBe(false)
    noteInserted()
    expect(await eventsFull(1)).toBe(true)
    expect(select).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('keeps recording when the count cannot be read', async () => {
    const { eventsFull } = await import('./capacity')
    count = null
    expect(await eventsFull(0)).toBe(false)
  })
})
