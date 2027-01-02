'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { fromDateTimeLocal } from '@/lib/format'
import {
  performProposeTimes,
  performRespond,
  performWithdraw,
  type SchedulingErrorCode,
  type SchedulingResult,
} from './scheduling-service'

export type SchedulingState = { errorCode?: SchedulingErrorCode | 'login_required'; success?: boolean } | undefined
export type StaffTimeState = { error?: string; success?: boolean } | undefined

const matchId = z.string().uuid()
const respondSchema = z.object({ matchId, proposalId: z.string().uuid(), action: z.enum(['accept', 'decline']) })

function refresh(id: string): void {
  revalidatePath(`/matches/${id}`)
  revalidatePath('/dashboard/matches')
}

async function signedIn() {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user ? { supabase, userId: user.id } : null
}

function finish(id: string, result: SchedulingResult): SchedulingState {
  if (!result.ok) return { errorCode: result.errorCode }
  refresh(id)
  return { success: true }
}

export async function proposeMatchTimes(_prev: SchedulingState, formData: FormData): Promise<SchedulingState> {
  const session = await signedIn()
  if (!session) return { errorCode: 'login_required' }
  const id = matchId.safeParse(formData.get('matchId'))
  if (!id.success) return { errorCode: 'failed' }

  const slots = formData.getAll('slot').map(String)
  // The "pick another time" field is a WAT wall-clock value from datetime-local.
  const custom = fromDateTimeLocal(String(formData.get('customSlot') ?? ''))
  if (custom) slots.push(custom)
  if (slots.length === 0) return { errorCode: 'bad_slots' }

  return finish(id.data, await performProposeTimes(session.supabase, createAdminClient(), session.userId, id.data, slots))
}

export async function respondToMatchTime(_prev: SchedulingState, formData: FormData): Promise<SchedulingState> {
  const session = await signedIn()
  if (!session) return { errorCode: 'login_required' }
  const parsed = respondSchema.safeParse({
    matchId: formData.get('matchId'),
    proposalId: formData.get('proposalId'),
    action: formData.get('action'),
  })
  if (!parsed.success) return { errorCode: 'failed' }
  const { matchId: id, proposalId, action } = parsed.data
  return finish(id, await performRespond(session.supabase, createAdminClient(), session.userId, id, proposalId, action))
}

export async function withdrawMatchTimes(_prev: SchedulingState, formData: FormData): Promise<SchedulingState> {
  const session = await signedIn()
  if (!session) return { errorCode: 'login_required' }
  const id = matchId.safeParse(formData.get('matchId'))
  if (!id.success) return { errorCode: 'failed' }
  return finish(id.data, await performWithdraw(session.supabase, createAdminClient(), session.userId, id.data))
}

const STAFF_MESSAGE: Record<string, string> = {
  not_staff: 'Only staff can set the time.',
  note_required: 'Add a note saying why.',
  not_found: 'Match not found.',
  not_schedulable: 'This match is no longer open.',
  locked: 'Check-in has already opened, so the time can be changed but not cleared.',
}

export async function staffSetAgreedAt(_prev: StaffTimeState, formData: FormData): Promise<StaffTimeState> {
  const staff = await requireStaff()
  const id = matchId.safeParse(formData.get('matchId'))
  if (!id.success) return { error: 'Missing match.' }
  const note = String(formData.get('note') ?? '').trim()
  if (!note) return { error: STAFF_MESSAGE.note_required }
  const raw = String(formData.get('agreedAt') ?? '')
  const at = raw ? fromDateTimeLocal(raw) : null
  if (raw && !at) return { error: 'Enter a valid date and time.' }

  const { data, error } = await createAdminClient().rpc('staff_set_agreed_at', {
    p_match: id.data,
    p_actor: staff.userId,
    // NULL clears the time; the generated type cannot express a nullable argument.
    p_at: at as string,
    p_note: note.slice(0, 500),
  })
  const status = !error && data && typeof data === 'object' && !Array.isArray(data) ? String(data.status) : 'failed'
  if (status !== 'ok') return { error: STAFF_MESSAGE[status] ?? 'Could not save the time. Please try again.' }

  refresh(id.data)
  revalidatePath(`/admin/matches/${id.data}/review`)
  return { success: true }
}
