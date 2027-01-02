import type { createAdminClient } from '@/lib/supabase/admin'
import { parseTemplateConfig, type TemplateConfig } from './template'

type Admin = ReturnType<typeof createAdminClient>

export interface Template { id: string; name: string; config: TemplateConfig }

/** Active templates, oldest first. One that no longer passes the cup form's rules is left out. */
export async function listTemplates(admin: Admin): Promise<Template[]> {
  const { data } = await admin
    .from('tournament_templates')
    .select('id, name, config, archived_at')
    .is('archived_at', null)
    .order('created_at')
  return (data ?? []).flatMap((row) => {
    const config = parseTemplateConfig(row.config)
    return config ? [{ id: row.id, name: row.name, config }] : []
  })
}
