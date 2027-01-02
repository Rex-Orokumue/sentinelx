'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { performReportNoShow, performRespondToReport } from './report-noshow-service'

export type NoShowActionState = { errorCode?: string; success?: boolean } | undefined

async function callerAndMatch(formData: FormData) {
  const {
    data: { user },
  } = await createClient().auth.getUser()
  if (!user) return { errorCode: 'login_required' as const }
  const matchId = z.string().uuid().safeParse(formData.get('matchId'))
  if (!matchId.success) return { errorCode: 'failed' as const }
  return { userId: user.id, matchId: matchId.data }
}

export async function reportNoShow(_prev: NoShowActionState, formData: FormData): Promise<NoShowActionState> {
  const who = await callerAndMatch(formData)
  if ('errorCode' in who) return who
  const result = await performReportNoShow({ admin: createAdminClient(), userId: who.userId }, who.matchId)
  if (!result.ok) return { errorCode: result.code }
  revalidatePath(`/matches/${who.matchId}`)
  return { success: true }
}

export async function respondToNoShowReport(_prev: NoShowActionState, formData: FormData): Promise<NoShowActionState> {
  const who = await callerAndMatch(formData)
  if ('errorCode' in who) return who
  const note = String(formData.get('note') ?? '')
  const result = await performRespondToReport({ admin: createAdminClient(), userId: who.userId }, who.matchId, note)
  if (!result.ok) return { errorCode: result.code }
  revalidatePath(`/matches/${who.matchId}`)
  return { success: true }
}
