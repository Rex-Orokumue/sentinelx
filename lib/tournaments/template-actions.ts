'use server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Json } from '@/lib/supabase/types'
import { parseTemplateConfig, templateFromCup } from './template'

export type TemplateState = { error?: string; success?: boolean } | undefined

export async function saveCupAsTemplate(_prev: TemplateState, formData: FormData): Promise<TemplateState> {
  const { userId } = await requireAdmin()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const name = String(formData.get('name') ?? '').trim()
  if (!name || name.length > 80) return { error: 'Name the template (80 characters at most).' }

  const admin = createAdminClient()
  const { data: cup } = await admin.from('tournaments').select('*').eq('id', tournamentId).maybeSingle()
  if (!cup) return { error: 'Tournament not found.' }
  const config = parseTemplateConfig(templateFromCup(cup))
  if (!config) return { error: 'Fix this cup’s settings first: it would not pass the cup form.' }

  const { error } = await admin
    .from('tournament_templates')
    .insert({ name, game_id: cup.game_id, config: config as unknown as NonNullable<Json>, created_by: userId })
  if (error) return { error: 'Could not save the template.' }
  revalidatePath('/admin/templates')
  return { success: true }
}

export async function archiveTemplate(formData: FormData): Promise<void> {
  await requireAdmin()
  const id = String(formData.get('id') ?? '')
  if (!id) return
  await createAdminClient().from('tournament_templates').update({ archived_at: new Date().toISOString() }).eq('id', id)
  revalidatePath('/admin/templates')
}
