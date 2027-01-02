'use server'
import { revalidatePath } from 'next/cache'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPromoSteps } from './promo-service'

function refresh(tournamentId: string) {
  revalidatePath('/admin')
  revalidatePath('/admin/today')
  revalidatePath(`/admin/tournaments/${tournamentId}/promote`)
}

export async function setPromoStep(formData: FormData): Promise<void> {
  const { userId } = await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const stepKey = String(formData.get('stepKey') ?? '')
  if (!tournamentId || !stepKey) return
  const done = formData.get('done') === 'true'
  await createAdminClient()
    .from('tournament_promo_steps')
    .update({ done_at: done ? new Date().toISOString() : null, done_by: done ? userId : null })
    .eq('tournament_id', tournamentId)
    .eq('step_key', stepKey)
  refresh(tournamentId)
}

// For cups published before the checklist existed.
export async function addPromoChecklist(formData: FormData): Promise<void> {
  await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const admin = createAdminClient()
  const { data: t } = await admin
    .from('tournaments')
    .select('status, registration_start, registration_end, tournament_start, tournament_end')
    .eq('id', tournamentId)
    .maybeSingle()
  if (!t || t.status === 'draft') return
  await createPromoSteps(
    admin,
    tournamentId,
    { registrationStart: t.registration_start, registrationEnd: t.registration_end, tournamentStart: t.tournament_start, tournamentEnd: t.tournament_end },
    new Date(),
  )
  refresh(tournamentId)
}
