import Link from 'next/link'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { requireStaff } from '@/lib/admin/auth'
import { createTournament } from '@/lib/tournaments/admin-actions'
import { TournamentForm } from '@/components/admin/TournamentForm'
import { TemplatePicker } from '@/components/admin/TemplatePicker'
import { createAdminClient } from '@/lib/supabase/admin'
import { EMPTY_TOURNAMENT_VALUES } from '@/lib/tournaments/form-values'
import { listTemplates } from '@/lib/tournaments/template-service'
import { duplicateValues, prefillFromTemplate } from '@/lib/tournaments/template'
import { fetchModeCatalogue } from '@/lib/tournaments/mode-catalogue'

export const metadata: Metadata = { title: 'New tournament · Admin · SentinelX' }

export default async function NewTournamentPage({
  searchParams,
}: {
  searchParams: { template?: string; from?: string; start?: string }
}) {
  const { isAdmin } = await requireStaff()
  const admin = createAdminClient()
  const start = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.start ?? '') ? (searchParams.start as string) : null
  const templates = await listTemplates(admin)
  const template = templates.find((t) => t.id === searchParams.template)
  const { data: source } = searchParams.from
    ? await admin.from('tournaments').select('*').eq('id', searchParams.from).maybeSingle()
    : { data: null }
  const initial = template
    ? prefillFromTemplate(template.config, template.name, start)
    : source
      ? duplicateValues(source, start)
      : EMPTY_TOURNAMENT_VALUES
  const supabase = createClient()
  const [{ data: games }, { data: seasons }, catalogue] = await Promise.all([
    supabase.from('games').select('id, name, slug, supported_formats').eq('active', true).order('name'),
    supabase.from('seasons').select('id, name').order('start_date', { ascending: false }),
    fetchModeCatalogue(),
  ])

  return (
    <section className="max-w-xl">
      <Link href="/admin/tournaments" className="text-sm text-violet-400 hover:text-violet-300">
        ← Tournaments
      </Link>
      <h2 className="mb-4 mt-2 text-base font-bold text-white">New tournament</h2>
      {templates.length > 0 && <TemplatePicker templates={templates} selected={template?.id} start={start ?? undefined} />}
      {(games ?? []).length === 0 ? (
        <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-300">
          No active games exist yet. Seed at least one game before creating a tournament.
        </p>
      ) : (
        <TournamentForm
          // Remounts when the prefill changes, so the inputs take the new defaults.
          key={`${searchParams.template ?? ''}:${searchParams.from ?? ''}:${start ?? ''}`}
          action={createTournament}
          games={(games ?? []).map((g) => ({
          id: g.id,
          name: g.name,
          slug: g.slug,
          supportedFormats: g.supported_formats ?? [],
        }))}
          seasons={seasons ?? []}
          catalogue={catalogue}
          initial={initial}
          slugLocked={false}
          isAdmin={isAdmin}
          submitLabel="Create tournament"
        />
      )}
    </section>
  )
}
