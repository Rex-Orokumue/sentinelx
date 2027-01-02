import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ctx = { isAdmin: true }
const updates: Record<string, unknown>[] = []
const deletes: string[] = []
let counts = { regs: 0, matches: 0 }
let countError = false

vi.mock('@/lib/admin/auth', () => ({
  requireStaff: async () => ctx,
  requireAdmin: async () => {
    if (!ctx.isAdmin) throw new Error('forbidden')
    return ctx
  },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({
    from: (table: string) => ({
      select: (_cols: string, opts?: { head?: boolean }) => {
        const eq = () =>
          opts?.head
            ? Promise.resolve({
                count: countError ? null : table === 'matches' ? counts.matches : counts.regs,
                error: countError ? { message: 'x' } : null,
              })
            : { maybeSingle: async () => ({ data: { status: 'completed', slug: 'cup' } }) }
        return { eq }
      },
      update: (row: Record<string, unknown>) => ({ eq: async () => (updates.push(row), { error: null }) }),
      delete: () => ({ eq: async (_c: string, id: string) => (deletes.push(id), { error: null }) }),
    }),
  }),
}))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('react-dom', async (original) => ({
  ...(await original<typeof import('react-dom')>()),
  useFormState: (_action: unknown, initial: unknown) => [initial, () => {}],
  useFormStatus: () => ({ pending: false }),
}))

import { deleteTournament, setTournamentHidden } from './admin-actions'
import { TournamentListRow, type AdminTournamentRow } from '@/components/admin/TournamentListRow'

const form = (fields: Record<string, string>) => {
  const d = new FormData()
  for (const [k, v] of Object.entries(fields)) d.set(k, v)
  return d
}

beforeEach(() => {
  updates.length = 0
  deletes.length = 0
  counts = { regs: 0, matches: 0 }
  countError = false
  ctx.isAdmin = true
})

describe('setTournamentHidden', () => {
  it('deactivates by setting is_test, touching nothing else', async () => {
    expect(await setTournamentHidden(undefined, form({ id: 't1', hidden: 'true' }))).toEqual({ success: true })
    expect(updates).toEqual([{ is_test: true }])
  })

  it('reactivates by clearing is_test', async () => {
    await setTournamentHidden(undefined, form({ id: 't1', hidden: 'false' }))
    expect(updates).toEqual([{ is_test: false }])
  })

  it('is admin only', async () => {
    ctx.isAdmin = false
    await expect(setTournamentHidden(undefined, form({ id: 't1', hidden: 'true' }))).rejects.toThrow('forbidden')
    expect(updates).toEqual([])
  })
})

describe('deleteTournament', () => {
  it('deletes a cup with no registrations and no matches, in any status', async () => {
    expect(await deleteTournament(undefined, form({ id: 't1' }))).toEqual({ success: true })
    expect(deletes).toEqual(['t1'])
  })

  it.each([
    ['a registration', { regs: 1, matches: 0 }],
    ['a match', { regs: 0, matches: 1 }],
  ])('refuses a cup with %s', async (_, c) => {
    counts = c
    const r = await deleteTournament(undefined, form({ id: 't1' }))
    expect(r?.error).toMatch(/Deactivate it instead/)
    expect(deletes).toEqual([])
  })

  it('refuses when the entry check fails', async () => {
    countError = true
    const r = await deleteTournament(undefined, form({ id: 't1' }))
    expect(r?.error).toMatch(/Nothing was deleted/)
    expect(deletes).toEqual([])
  })

  it('is admin only', async () => {
    ctx.isAdmin = false
    await expect(deleteTournament(undefined, form({ id: 't1' }))).rejects.toThrow('forbidden')
    expect(deletes).toEqual([])
  })
})

describe('TournamentListRow buttons', () => {
  const row: AdminTournamentRow = {
    id: 't1', title: 'Cup', slug: 'cup', status: 'completed', gameName: 'DLS', gameIconUrl: null, gameCategory: null,
    publishBlockers: [], isHidden: false, hasEntries: true, paidRegistrations: 3, acceptsInvitations: false, hasDisputedFinal: false,
  }
  const html = (t: Partial<AdminTournamentRow>, isAdmin = true) =>
    renderToStaticMarkup(createElement(TournamentListRow, { t: { ...row, ...t }, isAdmin }))

  it('offers Deactivate but not Delete once a cup has entries', () => {
    const h = html({})
    expect(h).toContain('Deactivate')
    expect(h).not.toContain('>Delete<')
  })

  it('offers Delete for a cup nobody entered', () => {
    expect(html({ hasEntries: false, paidRegistrations: 0 })).toContain('>Delete<')
  })

  it('shows the Deactivated badge and Reactivate for a hidden cup', () => {
    const h = html({ isHidden: true })
    expect(h).toContain('Deactivated')
    expect(h).toContain('Reactivate')
    expect(h).not.toContain('>Deactivate<')
  })

  it('shows neither button to moderators', () => {
    const h = html({ hasEntries: false }, false)
    expect(h).not.toContain('Deactivate')
    expect(h).not.toContain('>Delete<')
  })
})
