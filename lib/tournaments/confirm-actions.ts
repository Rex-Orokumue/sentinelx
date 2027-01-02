'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin, requireStaff } from '@/lib/admin/auth'

export type ConfirmState = { errorCode?: string; success?: boolean } | undefined
export type StaffEntryState = { error?: string; success?: boolean } | undefined

const uuid = z.string().uuid()

const REFUSALS: Record<string, string> = {
  not_found: 'Entry not found.',
  not_active: 'This entry is not active and paid.',
  not_releasable: 'This entry cannot be released: it is not active and paid in an open solo cup.',
  fixtures_exist: 'Fixtures already exist for this cup. Use a substitute instead.',
  needs_admin: 'There is no record of what was paid. Refund it by hand before removing the entry.',
  invitation_entry: 'Invitation entries cannot be released here. Refund by hand and use disqualify.',
}

const refresh = () => {
  revalidatePath('/dashboard')
  revalidatePath('/tournaments', 'layout')
  revalidatePath('/admin/tournaments', 'layout')
}

export async function confirmMySpot(_prev: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const {
    data: { user },
  } = await createClient().auth.getUser()
  if (!user) return { errorCode: 'login_required' }
  const id = uuid.safeParse(formData.get('registrationId'))
  if (!id.success) return { errorCode: 'failed' }
  // The database checks the entry belongs to p_actor.
  const { data, error } = await createAdminClient().rpc('confirm_registration', { p_reg: id.data, p_actor: user.id })
  if (error) return { errorCode: 'failed' }
  const status = (data as { status: string }).status
  if (status !== 'ok' && status !== 'already') return { errorCode: status }
  refresh()
  return { success: true }
}

function entryAndNote(formData: FormData): { error: string } | { id: string; note: string } {
  const id = uuid.safeParse(formData.get('registrationId'))
  if (!id.success) return { error: 'Missing entry.' }
  const note = String(formData.get('note') ?? '').trim().slice(0, 400)
  return note ? { id: id.data, note } : { error: 'Add a note saying why.' }
}

export async function staffConfirmEntry(_prev: StaffEntryState, formData: FormData): Promise<StaffEntryState> {
  const staff = await requireStaff()
  const input = entryAndNote(formData)
  if ('error' in input) return input
  const { data, error } = await createAdminClient().rpc('confirm_registration', {
    p_reg: input.id,
    p_actor: staff.userId,
    p_note: input.note,
  })
  if (error) return { error: 'Could not confirm. Please try again.' }
  const status = (data as { status: string }).status
  if (status !== 'ok' && status !== 'already') return { error: REFUSALS[status] ?? 'Could not confirm.' }
  refresh()
  return { success: true }
}

// Admin only: releasing refunds the entry to the player's wallet.
export async function staffReleaseEntry(_prev: StaffEntryState, formData: FormData): Promise<StaffEntryState> {
  await requireAdmin()
  const input = entryAndNote(formData)
  if ('error' in input) return input
  const { data, error } = await createAdminClient().rpc('release_unconfirmed_registration', {
    p_reg: input.id,
    p_reason: `admin: ${input.note}`,
  })
  if (error) return { error: 'Could not release. Please try again.' }
  const status = (data as { status: string }).status
  if (status !== 'released') return { error: REFUSALS[status] ?? 'Could not release.' }
  refresh()
  return { success: true }
}
