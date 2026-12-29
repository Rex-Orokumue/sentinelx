'use server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { isSide, matchSideLists } from './sides'

export type AssignSidesState = { error?: string; success?: boolean; assigned?: number; unmatched?: string[] } | undefined

type Admin = ReturnType<typeof createAdminClient>

// Sides decide who meets whom, so they are frozen once the bracket is public.
// Before that they may be set either side of closing registration; publishing
// refuses a draw that no longer matches them.
async function editableError(admin: Admin, tournamentId: string): Promise<string | null> {
  const { data: t } = await admin.from('tournaments').select('format, status').eq('id', tournamentId).maybeSingle()
  if (!t) return 'Tournament not found.'
  if (t.format !== 'intergroup') return 'Sides only apply to intergroup cups.'
  if (t.status !== 'registration_open' && t.status !== 'registration_closed')
    return 'Sides can only be changed before the bracket is published.'
  return null
}

function revalidate(tournamentId: string): void {
  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  revalidatePath(`/admin/tournaments/${tournamentId}/bracket`)
}

export async function assignSides(_prev: AssignSidesState, formData: FormData): Promise<AssignSidesState> {
  await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  if (!tournamentId) return { error: 'Missing tournament.' }

  const admin = createAdminClient()
  const refused = await editableError(admin, tournamentId)
  if (refused) return { error: refused }

  const { data: regs, error: regErr } = await admin
    .from('tournament_registrations')
    .select('id, player_id')
    .eq('tournament_id', tournamentId)
    .eq('status', 'active')
  if (regErr) return { error: 'Could not load the registrations. Please try again.' }
  const { data: profiles, error: profileErr } = await admin
    .from('profiles')
    .select('id, username')
    .in('id', (regs ?? []).map((r) => r.player_id))
  if (profileErr) return { error: 'Could not load the players. Please try again.' }
  const usernameById = new Map((profiles ?? []).map((p) => [p.id, p.username ?? '']))

  const matched = matchSideLists(
    String(formData.get('sideA') ?? ''),
    String(formData.get('sideB') ?? ''),
    (regs ?? []).map((r) => ({ registrationId: r.id, username: usernameById.get(r.player_id) ?? '' })),
  )
  if ('error' in matched) return { error: matched.error }

  let assigned = 0
  for (const side of ['a', 'b'] as const) {
    if (matched[side].length === 0) continue
    const { error } = await admin
      .from('tournament_registrations')
      .update({ side })
      .eq('tournament_id', tournamentId)
      .eq('status', 'active')
      .in('id', matched[side])
    if (error) return { error: 'Could not save the sides. Please try again.' }
    assigned += matched[side].length
  }

  revalidate(tournamentId)
  return { success: true, assigned, unmatched: matched.unmatched }
}

export async function setEntrantSide(_prev: AssignSidesState, formData: FormData): Promise<AssignSidesState> {
  await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const registrationId = String(formData.get('registrationId') ?? '')
  const value = String(formData.get('side') ?? '')
  if (!tournamentId || !registrationId) return { error: 'Missing registration.' }
  if (value !== '' && !isSide(value)) return { error: 'Choose side A, side B or none.' }

  const admin = createAdminClient()
  const refused = await editableError(admin, tournamentId)
  if (refused) return { error: refused }

  const { error } = await admin
    .from('tournament_registrations')
    .update({ side: value === '' ? null : value })
    .eq('id', registrationId)
    .eq('tournament_id', tournamentId)
    .eq('status', 'active')
  if (error) return { error: 'Could not save the side. Please try again.' }

  revalidate(tournamentId)
  return { success: true }
}
