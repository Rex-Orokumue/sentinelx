import type { createAdminClient } from '@/lib/supabase/admin'
import { notifyBoth } from '@/lib/notifications/send'
import { SITE_URL } from '@/lib/seo/site'
import { formatAnswerBy } from './confirm-view'
import { waitlistPosition } from './waitlist-offer'

type Admin = ReturnType<typeof createAdminClient>

// Holds a free spot for the first player on the waitlist for 12 hours. The
// database decides who and whether there is room.
export async function offerNextSpot(admin: Admin, tournamentId: string): Promise<string> {
  const { data, error } = await admin.rpc('offer_waitlist_spot', { p_tournament: tournamentId })
  if (error) throw new Error(`waitlist offer failed: ${error.message}`)
  const result = data as { status: string; player_id?: string; expires_at?: string }
  if (result.status !== 'offered' || !result.player_id || !result.expires_at) return result.status

  const { data: cup } = await admin.from('tournaments').select('title, slug').eq('id', tournamentId).maybeSingle()
  void notifyBoth(
    result.player_id,
    { type: 'spot_offered', tournament: cup?.title ?? 'Sentinel X', when: formatAnswerBy(result.expires_at) },
    'spot_offered',
    { link: `${SITE_URL}/tournaments/${cup?.slug ?? ''}` },
  )
  return result.status
}

// Fills spots freed by a release, a removal or an expired offer.
export async function sweepWaitlistOffers(admin: Admin): Promise<number> {
  const { data: cups } = await admin
    .from('tournaments')
    .select('id')
    .eq('registration_fee', 0)
    .eq('entry_unit', 'solo')
    .in('status', ['registration_open', 'registration_closed'])
  const ids = (cups ?? []).map((c) => c.id)
  if (ids.length === 0) return 0
  const { data: waiting } = await admin
    .from('tournament_registrations')
    .select('tournament_id')
    .in('tournament_id', ids)
    .eq('status', 'waitlisted')
    .is('offered_at', null)

  let offered = 0
  for (const id of Array.from(new Set((waiting ?? []).map((w) => w.tournament_id)))) {
    // Bounded: each pass offers a different player or stops.
    for (let i = 0; i < 64 && (await offerNextSpot(admin, id)) === 'offered'; i += 1) offered += 1
  }
  return offered
}

export async function acceptSpotOffer(admin: Admin, userId: string, registrationId: string): Promise<string> {
  const { data, error } = await admin.rpc('accept_waitlist_offer', { p_reg: registrationId, p_actor: userId })
  return error ? 'failed' : (data as { status: string }).status
}

export type MyWaitlistEntry = { registrationId: string; title: string; position: number; offerExpiresAt: string | null }

export async function loadMyWaitlist(admin: Admin, userId: string, tournamentId?: string): Promise<MyWaitlistEntry[]> {
  let query = admin
    .from('tournament_registrations')
    .select('id, tournament_id, tournament:tournaments(title, slug)')
    .eq('player_id', userId)
    .eq('status', 'waitlisted')
  if (tournamentId) query = query.eq('tournament_id', tournamentId)
  const { data } = await query
  const mine = (data ?? []) as unknown as { id: string; tournament_id: string; tournament: { title: string } | null }[]

  return Promise.all(
    mine.map(async (row) => {
      const { data: all } = await admin
        .from('tournament_registrations')
        .select('id, registered_at, offered_at, offer_expires_at')
        .eq('tournament_id', row.tournament_id)
        .eq('status', 'waitlisted')
      const entries = (all ?? []).map((e) => ({
        id: e.id,
        registeredAt: e.registered_at,
        offeredAt: e.offered_at,
        offerExpiresAt: e.offer_expires_at,
      }))
      const own = entries.find((e) => e.id === row.id)
      const live = own?.offerExpiresAt && new Date(own.offerExpiresAt).getTime() > Date.now() ? own.offerExpiresAt : null
      return {
        registrationId: row.id,
        title: row.tournament?.title ?? 'Sentinel X',
        position: waitlistPosition(entries, row.id) ?? 1,
        offerExpiresAt: live,
      }
    }),
  )
}
