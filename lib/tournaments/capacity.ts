import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

// Capacity is counted with the service role: a player's own client can only see
// their own registration, so it reads every cup as empty.
export async function paidSpots(admin: Admin, tournamentId: string): Promise<number> {
  const { count } = await admin
    .from('tournament_registrations')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('payment_status', 'paid')
    .eq('status', 'active')
  return count ?? 0
}

// Freed places held for a waitlisted player. Only free cups hold places.
export async function heldSpots(admin: Admin, tournamentId: string, feeNaira: number): Promise<number> {
  if (feeNaira !== 0) return 0
  const { count } = await admin
    .from('tournament_registrations')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('status', 'waitlisted')
    .gt('offer_expires_at', new Date().toISOString())
  return count ?? 0
}

/** A waitlisted player whose offer ran out may register again like anyone else. */
export function offerLapsed(
  entry: { status?: string | null; offered_at?: string | null; offer_expires_at?: string | null } | null | undefined,
  feeNaira: number,
): boolean {
  if (feeNaira !== 0 || entry?.status !== 'waitlisted' || !entry.offered_at) return false
  return !entry.offer_expires_at || new Date(entry.offer_expires_at).getTime() <= Date.now()
}

// Once fixtures or a points-race field exist, an entry is changed by substitute,
// not by release.
export async function fieldIsSet(admin: Admin, tournamentId: string): Promise<boolean> {
  const [{ data: matches }, { data: entrants }] = await Promise.all([
    admin.from('matches').select('id').eq('tournament_id', tournamentId).limit(1),
    admin.from('tournament_entrants').select('id').eq('tournament_id', tournamentId).limit(1),
  ])
  return !!matches?.length || !!entrants?.length
}
