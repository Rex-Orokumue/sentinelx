// Read-only cup money. Callers must have run requireAdmin() first.
import type { createAdminClient } from '@/lib/supabase/admin'
import { cupFinance, sumFinance } from '@/lib/tournaments/finance'

type Admin = ReturnType<typeof createAdminClient>

const CUP_COLUMNS = 'id, title, status, registration_fee, prize_pool, prize_second, prize_third, sponsor_name, sponsor_amount, tournament_start'

interface CupRow {
  id: string
  title: string
  status: string
  registration_fee: number
  prize_pool: number
  prize_second: number | null
  prize_third: number | null
  sponsor_name: string | null
  sponsor_amount: number
}

async function withFinance(admin: Admin, t: CupRow) {
  const { data, error } = await admin
    .from('tournament_registrations')
    .select('payment_status, payment_source, paystack_reference, replaces_registration_id, fee_waived, coin_discount_naira')
    .eq('tournament_id', t.id)
  // A failed read must not show as a cup that earned nothing.
  if (error) throw new Error(`finance: ${error.message}`)
  return {
    cup: { id: t.id, title: t.title, status: t.status, sponsorName: t.sponsor_name },
    finance: cupFinance(t, data ?? []),
  }
}

export async function getCupFinance(admin: Admin, tournamentId: string) {
  const { data } = await admin.from('tournaments').select(CUP_COLUMNS).eq('id', tournamentId).maybeSingle()
  return data ? withFinance(admin, data) : null
}

/** The latest real cups that got as far as players, newest first, with their totals. */
export async function getRecentCupFinance(admin: Admin, limit = 10) {
  const { data, error } = await admin
    .from('tournaments')
    .select(CUP_COLUMNS)
    .eq('is_test', false)
    .in('status', ['registration_open', 'registration_closed', 'active', 'completed'])
    .order('tournament_start', { ascending: false })
    .limit(limit)
  if (error) throw new Error(`finance: ${error.message}`)
  const cups = await Promise.all((data ?? []).map((t) => withFinance(admin, t)))
  return { cups, total: sumFinance(cups.map((c) => c.finance)) }
}
