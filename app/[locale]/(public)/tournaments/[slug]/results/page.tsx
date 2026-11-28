import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listCompletedMatches, groupCompletedMatchesByDate } from '@/lib/matches/completed-matches'
import { CompletedMatchesList } from '@/components/tournament/CompletedMatchesList'
import { ResultsDateFilter } from '@/components/tournament/ResultsDateFilter'
import { buildMetadata } from '@/lib/seo/metadata'
import type { Locale } from '@/i18n/locales'
import { DEFAULT_OG_IMAGE } from '@/lib/seo/site'
import { JsonLd } from '@/components/seo/JsonLd'
import { buildBreadcrumbJsonLd } from '@/lib/seo/schema/breadcrumb'
import { GameBadge } from '@/components/game/GameBadge'
import { resolveTournamentImageUrl } from '@/lib/games/icon'

type ResultsGameRef = { name: string; icon_url: string | null; slug: string | null; category: string | null } | null

function firstGame(g: unknown): ResultsGameRef {
  return (Array.isArray(g) ? g[0] ?? null : g) as ResultsGameRef
}

async function getTournament(slug: string) {
  const supabase = createClient()
  const { data } = await supabase
    .from('tournaments')
    .select('id, title, slug, status, card_image_url, games(name, icon_url, slug, category)')
    .eq('slug', slug)
    .maybeSingle()
  if (!data || data.status === 'draft') return null
  return data
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string; locale: Locale }>
  }
): Promise<Metadata> {
  const params = await props.params;
  const t = await getTournament(params.slug)
  if (!t) return { title: 'Results — Sentinel X' }
  return buildMetadata({
    title: `Results — ${t.title} | Sentinel X`,
    description: `Match results and scores for ${t.title} on Sentinel X.`,
    path: `/tournaments/${t.slug}/results`,
    image: DEFAULT_OG_IMAGE,
    locale: params.locale,
  })
}

export default async function TournamentResultsPage(
  props: {
    params: Promise<{ slug: string }>
    searchParams: Promise<{ date?: string }>
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const t = await getTournament(params.slug)
  if (!t) notFound()
  const game = firstGame(t.games)
  const gameImage = resolveTournamentImageUrl(t.card_image_url, game)

  const supabase = createClient()
  const matches = await listCompletedMatches(supabase, t.id)
  const groups = groupCompletedMatchesByDate(matches)
  const activeDate = searchParams.date
  const visibleGroups = activeDate ? groups.filter((g) => g.dateKey === activeDate) : groups

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Tournaments', path: '/tournaments' },
          { name: t.title, path: `/tournaments/${t.slug}` },
          { name: 'Results', path: `/tournaments/${t.slug}/results` },
        ])}
      />
      <Link href={`/tournaments/${t.slug}`} className="mt-6 mb-4 inline-block text-sm text-violet-400 hover:text-violet-300">
        ← {t.title}
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-black text-white">Results</h1>
        {game && (
          <GameBadge
            name={game.name}
            iconUrl={gameImage}
            category={game.category}
            size="md"
            showName
            className="text-xs font-semibold uppercase tracking-wide text-slate-500"
          />
        )}
      </div>
      <ResultsDateFilter groups={groups} activeDate={activeDate} basePath={`/tournaments/${t.slug}/results`} />
      <CompletedMatchesList groups={visibleGroups} />
    </div>
  )
}
