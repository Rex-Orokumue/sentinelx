import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ctx = { isAdmin: true }
const written: Record<string, unknown>[] = []
vi.mock('@/lib/admin/auth', () => ({ requireStaff: async () => ctx, requireAdmin: async () => ctx }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => (written.push(row), { select: () => ({ single: async () => ({ data: { id: 'new' }, error: null }) }) }),
      update: (row: Record<string, unknown>) => (written.push(row), { eq: async () => ({ error: null }) }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { status: 'draft', slug: 'cup' } }) }) }),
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

import { createTournament, updateTournament } from './admin-actions'
import { parseForm } from './admin-form'
import { TournamentForm } from '@/components/admin/TournamentForm'

const form = (extra: Record<string, string> = {}) => {
  const data = new FormData()
  const fields = { id: 't1', title: 'Cup', gameId: '11111111-1111-4111-8111-111111111111', registrationFee: '0', prizePool: '0', ...extra }
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}

beforeEach(() => {
  written.length = 0
  ctx.isAdmin = true
})

describe('the isTest field', () => {
  it('defaults to false and reads the checkbox', () => {
    expect(parseForm(form()).data?.isTest).toBe(false)
    expect(parseForm(form({ isTest: 'true' })).data?.isTest).toBe(true)
  })

  it.each([['create', createTournament], ['update', updateTournament]] as const)('an admin sets and clears it on %s', async (_, action) => {
    await action(undefined, form({ isTest: 'true' }))
    await action(undefined, form())
    expect(written.map((row) => row.is_test)).toEqual([true, false])
  })

  it.each([['create', createTournament], ['update', updateTournament]] as const)('a moderator cannot touch it on %s', async (_, action) => {
    ctx.isAdmin = false
    await action(undefined, form({ isTest: 'true' }))
    await action(undefined, form())
    expect(written).toHaveLength(2)
    for (const row of written) expect(row).not.toHaveProperty('is_test')
  })
})

describe('the test cup checkbox', () => {
  const render = (isAdmin: boolean) => renderToStaticMarkup(createElement(TournamentForm, {
    action: async () => undefined, games: [], seasons: [], slugLocked: false, submitLabel: 'Save', isAdmin,
    catalogue: { modes: [], formats: [], maps: [], matchRules: [], matchTypes: [] },
    initial: { isTest: true, title: '', slug: '', gameId: '' } as never,
  }))

  it('is shown to admins, ticked when the cup is a test', () => {
    expect(render(true)).toMatch(/<input[^>]*name="isTest"[^>]*checked/)
  })

  it('is not in the form for moderators', () => {
    expect(render(false)).not.toContain('isTest')
  })
})
