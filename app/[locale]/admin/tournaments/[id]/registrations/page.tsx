import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireStaff } from '@/lib/admin/auth'
import { RegistrationsTable, type AdminRegistrationRow } from '@/components/admin/RegistrationsTable'
import { ConfirmationsPanel } from '@/components/admin/ConfirmationsPanel'
import { WaitlistPanel } from '@/components/admin/WaitlistPanel'
import { AssignSidesPanel } from '@/components/admin/AssignSidesPanel'
import { WaiverForm } from '@/components/admin/WaiverForm'
import { WaiverRow, type AdminWaiver } from '@/components/admin/WaiverRow'
import { safeFetchRegistrationFields } from '@/lib/tournaments/registration-fields'

export const metadata: Metadata = { title: 'Registrations · Admin · SentinelX' }

type ProfileRef = { username: string | null; display_name?: string | null } | { username: string | null; display_name?: string | null }[] | null
function firstUsername(p: ProfileRef): string | null {
  return Array.isArray(p) ? p[0]?.username ?? null : p?.username ?? null
}

export default async function AdminRegistrationsPage({ params }: { params: { id: string } }) {
  const ctx = await requireStaff()
  const supabase = createClient()
  const { data: t } = await supabase
    .from('tournaments')
    .select('id, title, status, registration_fee, max_players, game_id, format, side_a_name, side_b_name, requires_confirmation')
    .eq('id', params.id)
    .maybeSingle()
  if (!t) notFound()

  const registrationFields = await safeFetchRegistrationFields(supabase, t.game_id)

  const [{ data }, { data: waiverRows }] = await Promise.all([
    supabase
      .from('tournament_registrations')
      .select(
        'id, player_id, payment_status, registered_at, reg_display_name, reg_whatsapp, registration_details, status, replaces_registration_id, side, confirm_requested_at, confirmed_at, profiles(username, display_name)',
      )
      .eq('tournament_id', t.id)
      .order('registered_at', { ascending: false }),
    supabase
      .from('tournament_fee_waivers')
      .select('id, reason, granted_at, redeemed_at, profiles!tournament_fee_waivers_player_id_fkey(username)')
      .eq('tournament_id', t.id)
      .order('granted_at', { ascending: false }),
  ])

  const rows: (AdminRegistrationRow & { confirmRequestedAt: string | null; confirmedAt: string | null })[] = ((data as unknown[] | null) ?? []).map((raw) => {
    const r = raw as {
      id: string
      player_id: string
      payment_status: string
      registered_at: string
      reg_display_name: string | null
      reg_whatsapp: string | null
      registration_details: Record<string, string> | null
      status: string
      replaces_registration_id: string | null
      confirm_requested_at: string | null
      confirmed_at: string | null
      profiles: ProfileRef
    }
    return {
      id: r.id,
      playerId: r.player_id,
      username: firstUsername(r.profiles),
      displayName: (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles)?.display_name ?? null,
      regDisplayName: r.reg_display_name,
      regWhatsapp: r.reg_whatsapp,
      registrationDetails: r.registration_details ?? {},
      paymentStatus: r.payment_status,
      registeredAt: r.registered_at,
      status: r.status,
      replacesRegistrationId: r.replaces_registration_id,
      confirmRequestedAt: r.confirm_requested_at,
      confirmedAt: r.confirmed_at,
    }
  })

  // The same entrants bracket generation draws from (seededPaidPlayers).
  const sideEntrants = ((data as unknown[] | null) ?? [])
    .map((raw) => raw as { id: string; payment_status: string; status: string; side: string | null; profiles: ProfileRef })
    .filter((r) => r.payment_status === 'paid' && r.status === 'active')
    .map((r) => ({ registrationId: r.id, username: firstUsername(r.profiles) ?? '(no username)', side: r.side }))
    .sort((x, y) => x.username.localeCompare(y.username))

  // Waitlisted players get their own panel — they're not competing yet, and
  // burying them in the main table makes them impossible to find when a slot
  // opens. The substitute autocomplete still reads from the same rows.
  const waitlistRows = rows.filter((r) => r.status === 'waitlisted')
  const registeredRows = rows.filter((r) => r.status !== 'waitlisted')

  const waivers: AdminWaiver[] = ((waiverRows as unknown[] | null) ?? []).map((raw) => {
    const w = raw as {
      id: string
      reason: string | null
      granted_at: string
      redeemed_at: string | null
      profiles: ProfileRef
    }
    return {
      id: w.id,
      username: firstUsername(w.profiles),
      reason: w.reason,
      grantedAt: w.granted_at,
      redeemedAt: w.redeemed_at,
    }
  })

  return (
    <section>
      <Link href="/admin/tournaments" className="text-sm text-violet-400 hover:text-violet-300">
        ← Tournaments
      </Link>
      <h2 className="mb-2 mt-2 text-base font-bold text-white">{t.title} · Registrations</h2>
      <p className="mb-4 text-sm text-slate-400">
        {registeredRows.filter((r) => r.paymentStatus === 'paid' && r.status === 'active').length} paid
        {' · '}
        {registeredRows.filter((r) => r.status === 'active').length} registered
        {t.max_players != null && ` · max ${t.max_players}`}
      </p>

      {t.format === 'intergroup' && (
        <AssignSidesPanel
          tournamentId={t.id}
          entrants={sideEntrants}
          names={{ side_a_name: t.side_a_name, side_b_name: t.side_b_name }}
          editable={t.status === 'registration_open' || t.status === 'registration_closed'}
        />
      )}

      {(ctx.isAdmin || waivers.length > 0) && (
        <div className="mb-6 space-y-3">
          {ctx.isAdmin && <WaiverForm tournamentId={t.id} />}
          {waivers.length > 0 && (
            <div className="space-y-2">
              {waivers.map((w) => (
                <WaiverRow key={w.id} waiver={w} tournamentId={t.id} canRevoke={ctx.isAdmin} />
              ))}
            </div>
          )}
        </div>
      )}

      {t.requires_confirmation && (
        <ConfirmationsPanel
          isAdmin={ctx.isAdmin}
          rows={registeredRows
            .filter((r) => r.paymentStatus === 'paid' && r.status === 'active')
            .map((r) => ({
              id: r.id,
              name: r.regDisplayName ?? r.displayName ?? r.username ?? 'Player',
              requestedAt: r.confirmRequestedAt,
              confirmedAt: r.confirmedAt,
            }))}
        />
      )}

      <WaitlistPanel rows={waitlistRows} tournamentId={t.id} tournamentTitle={t.title} fields={registrationFields} />

      {registeredRows.length === 0 ? (
        <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-500">
          No registrations yet.
        </p>
      ) : (
        <RegistrationsTable
          rows={registeredRows}
          tournamentId={t.id}
          tournamentStatus={t.status}
          tournamentTitle={t.title}
          registrationFee={t.registration_fee}
          isAdmin={ctx.isAdmin}
          waitlistUsernames={waitlistRows.map((r) => r.username).filter((u): u is string => !!u)}
          fields={registrationFields}
        />
      )}
    </section>
  )
}
