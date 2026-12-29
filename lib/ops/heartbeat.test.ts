import { beforeEach, describe, expect, it, vi } from 'vitest'

const upsert = vi.fn(async (_row: unknown, _options: unknown): Promise<{ error: unknown }> => ({ error: null }))
let broken = false

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    if (broken) throw new Error('no config')
    return { from: () => ({ upsert }) }
  },
}))

import { recordHeartbeat } from './heartbeat'

const written = () => upsert.mock.calls[0][0] as Record<string, unknown>

beforeEach(() => {
  broken = false
  upsert.mockClear()
  upsert.mockResolvedValue({ error: null })
  vi.stubEnv('CRON_SECRET', 'sekret-value-123')
})

describe('recordHeartbeat', () => {
  it('upserts one row per job on success', async () => {
    await recordHeartbeat('snapshot-ranks', { ok: true })
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(upsert.mock.calls[0][1]).toEqual({ onConflict: 'job' })
    expect(written()).toMatchObject({ job: 'snapshot-ranks', last_status: 'ok', last_error: null })
    expect(written().last_ok_at).toBe(written().updated_at)
  })

  it('leaves the last success alone on failure and keeps secrets out', async () => {
    await recordHeartbeat('snapshot-ranks', { ok: false, error: `Bearer abc.def and sekret-value-123 ${'x'.repeat(600)}` })
    expect(written()).not.toHaveProperty('last_ok_at')
    expect(written().last_status).toBe('error')
    expect(written().last_error).not.toMatch(/abc\.def|sekret-value-123/)
    expect((written().last_error as string).length).toBeLessThanOrEqual(300)
  })

  it('keeps email addresses and phone numbers out', async () => {
    await recordHeartbeat('a', { ok: false, error: 'send to ada.o+x@example.test failed for +2348012345678 and 08012345678' })
    expect(written().last_error).toBe('send to [email] failed for [number] and [number]')
  })

  it('never throws, and logs no secret', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    upsert.mockResolvedValueOnce({ error: { message: 'denied for sekret-value-123' } })
    await expect(recordHeartbeat('a', { ok: true })).resolves.toBeUndefined()
    upsert.mockRejectedValueOnce(new Error('Bearer abc.def'))
    await expect(recordHeartbeat('a', { ok: true })).resolves.toBeUndefined()
    broken = true
    await expect(recordHeartbeat('a', { ok: true })).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledTimes(3)
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/sekret-value-123|abc\.def/)
    log.mockRestore()
  })
})
