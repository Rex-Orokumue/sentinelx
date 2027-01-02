import { describe, it, expect, vi } from 'vitest'

const insert = vi.fn(async () => ({ error: null }))

// Every query in addSubstitute is a chain ending in maybeSingle() or an await.
function chain(result: unknown): unknown {
  const node: Record<string, unknown> = {
    maybeSingle: async () => ({ data: result }),
    then: (resolve: (v: unknown) => void) => resolve({ data: null }),
  }
  for (const m of ['select', 'eq', 'ilike', 'in', 'or']) node[m] = () => node
  return node
}

let registrationReads = 0
let removedSide: string | null = null
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'profiles') return chain({ id: 'sub1', username: 'ada', display_name: 'Something Else', whatsapp_number: null })
      if (table === 'tournament_registrations') {
        // 1st read: the disqualified registration. 2nd: no waitlist row for the substitute.
        const row = registrationReads++ === 0 ? { id: 'r1', player_id: 'p1', status: 'disqualified', side: removedSide } : null
        return { select: () => chain(row), insert }
      }
      return chain(null)
    },
  }),
}))
vi.mock('@/lib/admin/auth', () => ({ requireAdmin: vi.fn(), requireStaff: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { addSubstitute } from './registrations-admin-actions'

describe('addSubstitute — registration name', () => {
  it("records the substitute's username, not their display name", async () => {
    const form = new FormData()
    form.set('tournamentId', 't1')
    form.set('disqualifiedRegistrationId', 'r1')
    form.set('username', 'ada')

    await addSubstitute(undefined, form)

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ reg_display_name: 'ada' }))
  })
})

describe('addSubstitute — intergroup side', () => {
  it('puts the substitute on the side of the player they replace', async () => {
    registrationReads = 0
    removedSide = 'b'
    insert.mockClear()
    const form = new FormData()
    form.set('tournamentId', 't1')
    form.set('disqualifiedRegistrationId', 'r1')
    form.set('username', 'ada')

    await addSubstitute(undefined, form)

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ side: 'b' }))
  })
})
