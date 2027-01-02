import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.client }))
const { requireAdmin } = vi.hoisted(() => ({ requireAdmin: vi.fn() }))
vi.mock('@/lib/admin/auth', () => ({ requireAdmin }))

import { saveCupAsTemplate, archiveTemplate } from './template-actions'
import { listTemplates } from './template-service'

const tables: Record<string, Record<string, unknown>[]> = {}
const cup = {
  id: 'c1', title: 'DLS Cup', game_id: '11111111-1111-4111-8111-111111111111', registration_fee: 500, prize_pool: 0, max_players: 24,
  accepts_coins: true, tournament_type: 'open', format: 'group_knockout', manual_knockout_pairing: false,
  competition_format: 'head_to_head', entry_unit: 'solo', sponsor_amount: 0,
  registration_start: null, registration_end: null, tournament_start: null, tournament_end: null,
}
const form = (o: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(o)) fd.set(k, v); return fd }

beforeEach(() => {
  vi.clearAllMocks()
  requireAdmin.mockResolvedValue({ userId: 'a1' })
  tables.tournaments = [cup]
  tables.tournament_templates = []
  state.client = fakeSupabase(tables).client
})

describe('saveCupAsTemplate', () => {
  it('saves the cup’s settings under a name', async () => {
    expect(await saveCupAsTemplate(undefined, form({ tournamentId: 'c1', name: 'Weekly DLS' }))).toEqual({ success: true })
    expect(tables.tournament_templates[0]).toMatchObject({ name: 'Weekly DLS', game_id: cup.game_id, created_by: 'a1' })
    expect((tables.tournament_templates[0].config as { values: { registrationFee: string } }).values.registrationFee).toBe('500')
  })
  it('needs a name', async () => {
    expect(await saveCupAsTemplate(undefined, form({ tournamentId: 'c1', name: ' ' }))).toEqual({ error: 'Name the template (80 characters at most).' })
  })
  it('writes nothing for a non-admin', async () => {
    requireAdmin.mockRejectedValue(new Error('redirect'))
    await expect(saveCupAsTemplate(undefined, form({ tournamentId: 'c1', name: 'x' }))).rejects.toThrow('redirect')
    await expect(archiveTemplate(form({ id: 't1' }))).rejects.toThrow('redirect')
    expect(tables.tournament_templates).toEqual([])
  })
})

describe('archiving', () => {
  it('hides an archived template from the list', async () => {
    await saveCupAsTemplate(undefined, form({ tournamentId: 'c1', name: 'Weekly DLS' }))
    tables.tournament_templates[0].id = 't1'
    expect(await listTemplates(state.client as never)).toHaveLength(1)
    await archiveTemplate(form({ id: 't1' }))
    expect(await listTemplates(state.client as never)).toEqual([])
  })
})
