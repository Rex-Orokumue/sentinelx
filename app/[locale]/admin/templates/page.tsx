import type { Metadata } from 'next'
import Link from 'next/link'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { listTemplates } from '@/lib/tournaments/template-service'
import { archiveTemplate } from '@/lib/tournaments/template-actions'
import { TemplatePicker } from '@/components/admin/TemplatePicker'
import { formatNaira } from '@/lib/format'

export const metadata: Metadata = { title: 'Templates · Admin · SentinelX' }

export default async function AdminTemplatesPage() {
  const { isAdmin } = await requireStaff()
  const templates = await listTemplates(createAdminClient())

  return (
    <section className="max-w-xl">
      <h2 className="mb-4 text-base font-bold text-white">Cup templates</h2>
      {templates.length === 0 ? (
        <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-400">
          No templates yet. Open a cup’s edit page and use “Save as template”.{' '}
          <Link href="/admin/tournaments" className="text-violet-400">Tournaments →</Link>
        </p>
      ) : (
        <>
          <TemplatePicker templates={templates} action="/admin/tournaments/new" />
          <ul className="space-y-2">
            {templates.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{t.name}</p>
                  <p className="text-xs text-slate-500">
                    {Number(t.config.values.registrationFee) ? formatNaira(Number(t.config.values.registrationFee)) : 'Free'}
                    {t.config.values.maxPlayers && ` · ${t.config.values.maxPlayers} players`}
                    {` · prizes ${formatNaira(Number(t.config.values.prizePool) || 0)}`}
                  </p>
                </div>
                {isAdmin && (
                  <form action={archiveTemplate}>
                    <input type="hidden" name="id" value={t.id} />
                    <button type="submit" className="text-xs font-bold text-red-400 hover:text-red-300">Archive</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
