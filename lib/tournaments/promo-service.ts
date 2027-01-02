import type { createAdminClient } from '@/lib/supabase/admin'
import { SITE_URL } from '@/lib/seo/site'
import { promoSteps, type PromoDates } from './promo-schedule'
import { announcementText } from './announcement-text'

type Admin = ReturnType<typeof createAdminClient>

/** Adds whichever default steps the cup does not have yet; existing ticks are left alone. */
export async function createPromoSteps(admin: Admin, tournamentId: string, dates: PromoDates, now: Date): Promise<void> {
  const { data: existing } = await admin.from('tournament_promo_steps').select('step_key').eq('tournament_id', tournamentId)
  const have = new Set((existing ?? []).map((s) => s.step_key))
  const rows = promoSteps(dates, now)
    .filter((s) => !have.has(s.step_key))
    .map((s) => ({ ...s, tournament_id: tournamentId }))
  if (rows.length === 0) return
  const { error } = await admin.from('tournament_promo_steps').insert(rows)
  if (error && error.code !== '23505') console.error('[promo] could not create steps', { tournamentId, message: error.message })
}

export async function getPromoKit(admin: Admin, tournamentId: string) {
  const { data: t } = await admin
    .from('tournaments')
    .select('id, slug, title, status, registration_fee, prize_pool, max_players, registration_end, game:games(name)')
    .eq('id', tournamentId)
    .maybeSingle()
  if (!t) return null

  const [{ count }, { data: steps }] = await Promise.all([
    admin
      .from('tournament_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('tournament_id', tournamentId)
      .eq('payment_status', 'paid'),
    admin
      .from('tournament_promo_steps')
      .select('step_key, due_at, done_at')
      .eq('tournament_id', tournamentId)
      .order('due_at'),
  ])

  const game = Array.isArray(t.game) ? t.game[0] : t.game
  const cup = {
    title: t.title,
    gameName: game?.name ?? 'Esports',
    prizePool: t.prize_pool ?? 0,
    registrationFee: t.registration_fee ?? 0,
    spotsLeft: t.max_players ? Math.max(0, t.max_players - (count ?? 0)) : null,
    closesAt: t.registration_end,
    url: `${SITE_URL}/tournaments/${t.slug}`,
  }
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    text: { en: announcementText('en', cup), pcm: announcementText('pcm', cup) },
    steps: steps ?? [],
  }
}
