'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { acceptSpotOffer, offerNextSpot } from './waitlist-offer-service'

export type SpotState = { errorCode?: string; success?: boolean } | undefined
export type OfferState = { error?: string; success?: boolean } | undefined

const uuid = z.string().uuid()

export async function acceptSpot(_prev: SpotState, formData: FormData): Promise<SpotState> {
  const {
    data: { user },
  } = await createClient().auth.getUser()
  if (!user) return { errorCode: 'login_required' }
  const id = uuid.safeParse(formData.get('registrationId'))
  if (!id.success) return { errorCode: 'failed' }
  const status = await acceptSpotOffer(createAdminClient(), user.id, id.data)
  if (status !== 'ok' && status !== 'already') return { errorCode: status }
  revalidatePath('/dashboard')
  revalidatePath('/tournaments', 'layout')
  return { success: true }
}

const REFUSALS: Record<string, string> = {
  full: 'There is no free spot, or one is already held for someone.',
  none: 'Nobody on the waitlist is still waiting for an offer.',
  not_eligible: 'Offers work for free solo cups before fixtures exist. Use Add or a substitute instead.',
}

export async function offerFirstWaitlisted(_prev: OfferState, formData: FormData): Promise<OfferState> {
  await requireStaff()
  const id = uuid.safeParse(formData.get('tournamentId'))
  if (!id.success) return { error: 'Missing tournament.' }
  const status = await offerNextSpot(createAdminClient(), id.data)
  if (status !== 'offered') return { error: REFUSALS[status] ?? 'Could not send an offer.' }
  revalidatePath(`/admin/tournaments/${id.data}/registrations`)
  return { success: true }
}
