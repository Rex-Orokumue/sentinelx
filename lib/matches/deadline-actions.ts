'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { formatDateTime, fromDateTimeLocal } from '@/lib/format'

export type DeadlineState = { error?: string; success?: boolean } | undefined

// Staff move or remove a fixture's play-by deadline. The reason is kept in the
// staff-only log, because matches is publicly readable.
export async function staffSetPlayBy(_prev: DeadlineState, formData: FormData): Promise<DeadlineState> {
  const staff = await requireStaff()
  const id = z.string().uuid().safeParse(formData.get('matchId'))
  if (!id.success) return { error: 'Missing match.' }
  const note = String(formData.get('note') ?? '').trim()
  if (!note) return { error: 'Add a note saying why.' }
  const raw = String(formData.get('playBy') ?? '')
  const playBy = raw ? fromDateTimeLocal(raw) : null
  if (raw && !playBy) return { error: 'Enter a valid date and time.' }

  const admin = createAdminClient()
  const { data: m } = await admin.from('matches').select('status, scheduled_at, agreed_at').eq('id', id.data).maybeSingle()
  if (!m) return { error: 'Match not found.' }
  if (m.status !== 'scheduled' && m.status !== 'live') return { error: 'This match is no longer open.' }
  if (playBy && m.scheduled_at && new Date(playBy) <= new Date(m.scheduled_at)) {
    return { error: 'The deadline must be after the match date.' }
  }

  // A new deadline means the no-show sweep should look at the match again.
  const { error } = await admin.from('matches').update({ play_by: playBy, noshow_flagged_at: null }).eq('id', id.data)
  if (error) return { error: 'Could not save the deadline. Please try again.' }
  await admin.from('match_agreed_time_log').insert({
    match_id: id.data,
    actor_id: staff.userId,
    agreed_at: m.agreed_at,
    note: `Play-by ${playBy ? `set to ${formatDateTime(playBy)} WAT` : 'removed'}: ${note}`.slice(0, 500),
  })

  revalidatePath(`/matches/${id.data}`)
  revalidatePath(`/admin/matches/${id.data}/review`)
  return { success: true }
}
